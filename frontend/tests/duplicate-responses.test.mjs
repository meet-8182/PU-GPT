import { test, expect } from '@playwright/test';

const BASE = 'http://localhost:5173';

test('count POST requests for single question submit', async ({ page }) => {
  // Count POST requests to /api/chat/ask
  let postCount = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/chat/ask')) {
      postCount++;
      console.log(`[POST #${postCount}] ${request.method()} ${request.url()}`);
    }
  });

  // Also count SSE connections / responses
  let sseResponses = 0;
  page.on('response', (response) => {
    if (response.url().includes('/api/chat/ask') && response.status() === 200) {
      sseResponses++;
      console.log(`[SSE response #${sseResponses}] ${response.status()}`);
    }
  });

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.fill('#email', 'student@pu.edu');
  await page.fill('#password', 'SecureStudent123!');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/ask**', { timeout: 15000 });
  await page.waitForTimeout(500);

  // First question
  await page.fill('textarea[aria-label="Your question"]', 'Explain quicksort');
  await page.press('textarea[aria-label="Your question"]', 'Enter');
  
  // Wait for answer
  await page.waitForFunction(
    () => {
      if (document.querySelector('[data-message-streaming="true"]')) return false;
      const bubbles = [...document.querySelectorAll('[data-message-role="assistant"] .pu-msg-bubble')];
      const last = bubbles[bubbles.length - 1];
      return Boolean(last && last.textContent.trim().length > 40);
    },
    { timeout: 120000 }
  ).catch(() => {});
  await page.waitForTimeout(2000);

  const q1Count = postCount;
  const q1Sse = sseResponses;
  console.log(`\nAfter question 1: POST count=${q1Count}, SSE responses=${q1Sse}`);
  console.log(`Assistant messages: ${await page.locator('[data-message-role="assistant"]').count()}`);

  // Second question (without refreshing)
  await page.fill('textarea[aria-label="Your question"]', 'Explain bubble sort');
  await page.press('textarea[aria-label="Your question"]', 'Enter');

  await page.waitForFunction(
    () => {
      if (document.querySelector('[data-message-streaming="true"]')) return false;
      const bubbles = [...document.querySelectorAll('[data-message-role="assistant"] .pu-msg-bubble')];
      const last = bubbles[bubbles.length - 1];
      return Boolean(last && last.textContent.trim().length > 40);
    },
    { timeout: 120000 }
  ).catch(() => {});
  await page.waitForTimeout(2000);

  const q2Count = postCount;
  const q2Sse = sseResponses;
  console.log(`\nAfter question 2: POST count=${q2Count}, SSE responses=${q2Sse}`);
  console.log(`Assistant messages: ${await page.locator('[data-message-role="assistant"]').count()}`);

  // Assertions
  console.log('\n=== RESULTS ===');
  console.log(`POST requests for question 1: ${q1Count}`);
  console.log(`POST requests for question 2: ${q2Count}`);
  console.log(`Incremental POST requests: ${q2Count - q1Count}`);
  console.log(`Assistant messages count: ${await page.locator('[data-message-role="assistant"]').count()}`);

  // With proper fix, each question should produce exactly 1 POST request
  // and the assistant message count should increase by 1 each time
  expect(q2Count - q1Count).toBe(1);  // One new POST for the second question
  expect(await page.locator('[data-message-role="assistant"]').count()).toBe(2);  // Two assistant messages total
});