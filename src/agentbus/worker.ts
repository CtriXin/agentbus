/**
 * AgentBus Worker
 * Poll messages, claim via compound lock, process, write receipts, advance cursor
 */

import type { Message, Receipt } from './schema.js';
import type {
  PollResult,
  WorkerConfig,
  MessageHandler,
  CompoundLockKey,
} from './types.js';
import {
  readCursor,
  writeCursor,
  listMessagesSince,
  writeReceipt,
  hasReceipt,
  appendMessage,
  readManifest,
  readMessage,
} from './backend-fs.js';
import { tryAcquireLock, releaseLock } from './lock.js';
import { tryCompleteRoom } from './orchestrator.js';

/**
 * Check if a message is addressed to this participant
 */
function isMessageForMe(message: Message, myParticipantId: string): boolean {
  return message.to === '*' || message.to === myParticipantId;
}

/**
 * Check if a message should be processed by workers
 * System messages are internal and should be skipped
 */
function shouldProcessMessage(message: Message): boolean {
  return message.msg_type !== 'system';
}

async function findMessageById(
  dataDir: string,
  roomId: string,
  msgId: string
): Promise<Message | null> {
  const manifest = await readManifest(dataDir, roomId);
  for (let seq = 1; seq <= manifest.room.message_seq; seq++) {
    const msg = await readMessage(dataDir, roomId, seq);
    if (msg?.msg_id === msgId) {
      return msg;
    }
  }
  return null;
}

export async function claimNextMessage(
  config: Pick<WorkerConfig, 'participant_id' | 'room_id' | 'data_dir' | 'lock_ttl_ms'>
): Promise<Message | null> {
  const { participant_id, room_id, data_dir, lock_ttl_ms } = config;

  if (!(await isRoomOpen(data_dir, room_id))) {
    return null;
  }

  const cursor = await readCursor(data_dir, room_id, participant_id);
  const messages = await listMessagesSince(data_dir, room_id, cursor);

  if (messages.length === 0) {
    return null;
  }

  for (const message of messages) {
    if (!shouldProcessMessage(message)) continue;
    if (!isMessageForMe(message, participant_id)) continue;

    const hasExistingReceipt = await hasReceipt(
      data_dir,
      room_id,
      message.msg_id,
      participant_id
    );
    if (hasExistingReceipt) continue;

    const lockKey: CompoundLockKey = {
      room_id,
      msg_id: message.msg_id,
      participant_id,
    };

    const lockResult = await tryAcquireLock(data_dir, lockKey, lock_ttl_ms);
    if (!lockResult.success) continue;

    await writeReceipt(
      data_dir,
      room_id,
      message.msg_id,
      participant_id,
      'PROCESSING'
    );

    return message;
  }

  const maxSeq = Math.max(...messages.map((m) => m.seq));
  if (maxSeq > cursor) {
    await writeCursor(data_dir, room_id, participant_id, maxSeq);
  }

  return null;
}

export async function submitAnswer(
  config: Pick<WorkerConfig, 'participant_id' | 'room_id' | 'data_dir'>,
  msgId: string,
  answer: unknown,
  error?: string
): Promise<void> {
  const { participant_id, room_id, data_dir } = config;
  const message = await findMessageById(data_dir, room_id, msgId);
  if (!message) {
    throw new Error(`Message not found: ${msgId}`);
  }

  const lockKey: CompoundLockKey = {
    room_id,
    msg_id: msgId,
    participant_id,
  };

  try {
    let answerSeq: number | undefined;
    if (!error && answer !== undefined) {
      const answerMsg = await appendMessage(
        data_dir,
        room_id,
        'answer',
        participant_id,
        message.from,
        { answer, in_reply_to: message.msg_id }
      );
      answerSeq = answerMsg.seq;
    }

    await writeReceipt(
      data_dir,
      room_id,
      message.msg_id,
      participant_id,
      error ? 'ERROR' : 'ANSWERED',
      { answerSeq, error }
    );

    await tryCompleteRoom({
      room_id,
      orchestrator_id: message.from,
      data_dir,
      max_rounds: 1,
      timeout_ms: 0,
    });

    await writeCursor(data_dir, room_id, participant_id, message.seq);
  } finally {
    await releaseLock(data_dir, lockKey);
  }
}

/**
 * Poll for a single message to process
 * Implements the strict sequence:
 * 1. Read seq > cursor
 * 2. Skip messages not for me
 * 3. Skip if receipt exists
 * 4. Try compound lock claim
 * 5. Write PROCESSING receipt
 * 6. Generate answer
 * 7. Write answer message + ANSWERED receipt
 * 8. Advance cursor
 */
export async function pollOnce(config: WorkerConfig): Promise<PollResult> {
  const { participant_id, room_id, data_dir, handler } = config;
  const cursor = await readCursor(data_dir, room_id, participant_id);

  const message = await claimNextMessage(config);
  if (!message) {
    return {
      cursor_advanced: false,
      new_cursor: cursor,
    };
  }

  let answer: unknown;
  let error: string | undefined;

  try {
    const result = await handler(message);
    answer = result.answer;
    error = result.error;
  } catch (err) {
    error = (err as Error).message;
  }

  await submitAnswer(config, message.msg_id, answer, error);
  const newCursor = await readCursor(data_dir, room_id, participant_id);

  return {
    message,
    receipt: undefined,
    cursor_advanced: true,
    new_cursor: newCursor,
  };
}

/**
 * Check if room is still open
 */
async function isRoomOpen(dataDir: string, roomId: string): Promise<boolean> {
  try {
    const manifest = await readManifest(dataDir, roomId);
    return manifest.room.status === 'OPEN';
  } catch {
    return false;
  }
}

/**
 * Worker loop that continuously polls
 * Exits when:
 * 1. Signal is aborted
 * 2. Room is closed
 */
export async function workerLoop(
  config: WorkerConfig,
  signal?: AbortSignal
): Promise<void> {
  while (!signal?.aborted) {
    // Check if room is still open
    const roomOpen = await isRoomOpen(config.data_dir, config.room_id);
    if (!roomOpen) {
      console.log(`Room ${config.room_id} is closed, worker ${config.participant_id} exiting`);
      return;
    }

    try {
      const result = await pollOnce(config);

      // If no work was done, wait before polling again
      if (!result.cursor_advanced) {
        await sleep(config.poll_interval_ms);
      }
      // If work was done, immediately poll again for more messages
    } catch (err) {
      // Log error but continue looping
      console.error(`Worker error: ${(err as Error).message}`);
      await sleep(config.poll_interval_ms);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Create a simple worker that runs until signal aborts
 */
export function createWorker(
  config: Omit<WorkerConfig, 'poll_interval_ms' | 'lock_ttl_ms'> & {
    poll_interval_ms?: number;
    lock_ttl_ms?: number;
  }
): {
  start: (signal?: AbortSignal) => Promise<void>;
  pollOnce: () => Promise<PollResult>;
} {
  const fullConfig: WorkerConfig = {
    ...config,
    poll_interval_ms: config.poll_interval_ms ?? 1000,
    lock_ttl_ms: config.lock_ttl_ms ?? 30000,
  };

  return {
    start: (signal) => workerLoop(fullConfig, signal),
    pollOnce: () => pollOnce(fullConfig),
  };
}
