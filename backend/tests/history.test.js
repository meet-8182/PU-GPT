import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

import { Conversation } from '../src/models/index.js';
import { getConversationHistory } from '../src/services/chat.js';

function stubConversationFind(documents) {
  const calls = [];
  mock.method(Conversation, 'find', (filter) => {
    calls.push(filter);
    return {
      sort: () => ({
        lean: async () => documents,
      }),
    };
  });
  return calls;
}

test('history only asks for conversations with an assistant answer', async (t) => {
  t.after(() => mock.restoreAll());
  const calls = stubConversationFind([]);

  await getConversationHistory('student-1');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].studentId, 'student-1');
  assert.deepEqual(calls[0].messages, { $elemMatch: { role: 'assistant' } });
  assert.equal(calls[0].subject, undefined);
});

test('history passes an explicit subject filter through', async (t) => {
  t.after(() => mock.restoreAll());
  const calls = stubConversationFind([]);

  await getConversationHistory('student-1', 'Data Structures');

  assert.equal(calls[0].subject, 'Data Structures');
});

test('history de-duplicates conversations and keeps PDF conversations', async (t) => {
  t.after(() => mock.restoreAll());

  const pdfConversation = {
    _id: 'conversation-a',
    title: 'Data Structures PDF',
    subject: 'Data Structures',
    updatedAt: new Date('2026-01-02T00:00:00Z'),
    messages: [
      {
        role: 'user',
        content: '[File]',
        attachments: [{ type: 'pdf', filename: 'notes.pdf' }],
      },
      { role: 'assistant', content: 'Here is a summary.' },
    ],
  };
  const textConversation = {
    _id: 'conversation-b',
    title: 'Operating Systems',
    subject: 'Operating Systems',
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    messages: [
      { role: 'user', content: 'What is a process?' },
      { role: 'assistant', content: 'A process is a running program.' },
    ],
  };

  stubConversationFind([pdfConversation, { ...pdfConversation }, textConversation]);

  const history = await getConversationHistory('student-1');

  assert.deepEqual(
    history.map((conversation) => String(conversation._id)),
    ['conversation-a', 'conversation-b']
  );

  const pdf = history.find((conversation) => conversation._id === 'conversation-a');
  assert.equal(pdf.messages[0].attachments[0].type, 'pdf');
  assert.equal(pdf.title, 'Data Structures PDF');
});

test('history survives an empty conversation list', async (t) => {
  t.after(() => mock.restoreAll());
  stubConversationFind([]);

  assert.deepEqual(await getConversationHistory('student-1'), []);
});
