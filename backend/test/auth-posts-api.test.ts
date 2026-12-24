import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { migrate } from '../src/database/migrations.js';
import { openDatabase } from '../src/database/sqlite.js';

process.env.JWT_SECRET = 'integration-test-secret-with-more-than-32-characters';

interface JsonResponse {
  error?: string;
  user?: { id: number; username: string; email: string };
  accessToken?: string;
  items?: Array<Record<string, unknown>>;
  id?: number;
  title?: string;
  content?: string;
  deleted?: boolean;
  children?: Array<Record<string, unknown>>;
}

test('authenticates users and enforces ownership for posts and nested comments', async () => {
  const db = openDatabase(':memory:');
  await migrate(db);
  const server = createApp(db).listen(0);
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const request = async (
    path: string,
    method = 'GET',
    body?: object,
    token?: string,
  ): Promise<{ status: number; data: JsonResponse }> => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = response.status === 204 ? {} : await response.json() as JsonResponse;
    return { status: response.status, data };
  };

  try {
    const missingToken = await request('/api/posts', 'POST', { title: 'Private', content: 'No token' });
    assert.equal(missingToken.status, 401);
    const invalidToken = await request('/api/posts', 'POST', { title: 'Private', content: 'Bad token' }, 'not-a-jwt');
    assert.equal(invalidToken.status, 401);

    const registeredOwner = await request('/api/auth/register', 'POST', {
      username: 'owner_user', email: 'OWNER@example.test', password: 'correct-horse-123',
    });
    assert.equal(registeredOwner.status, 201);
    assert.ok(registeredOwner.data.accessToken);
    assert.equal(registeredOwner.data.user?.email, 'owner@example.test');
    const ownerToken = registeredOwner.data.accessToken!;

    const duplicate = await request('/api/auth/register', 'POST', {
      username: 'another_name', email: 'owner@example.test', password: 'correct-horse-123',
    });
    assert.equal(duplicate.status, 409);

    const badLogin = await request('/api/auth/login', 'POST', {
      email: 'owner@example.test', password: 'incorrect-password',
    });
    assert.equal(badLogin.status, 401);
    const login = await request('/api/auth/login', 'POST', {
      email: 'OWNER@example.test', password: 'correct-horse-123',
    });
    assert.equal(login.status, 200);
    assert.ok(login.data.accessToken);

    const registeredOther = await request('/api/auth/register', 'POST', {
      username: 'other_user', email: 'other@example.test', password: 'another-password-123',
    });
    assert.equal(registeredOther.status, 201);
    const otherToken = registeredOther.data.accessToken!;

    const createdPost = await request('/api/posts', 'POST', {
      title: 'Integration post', content: 'Original content', tags: ['testing'],
    }, ownerToken);
    assert.equal(createdPost.status, 201);
    const postId = createdPost.data.id!;

    const otherEdit = await request(`/api/posts/${postId}`, 'PATCH', { title: 'Hijacked title' }, otherToken);
    assert.equal(otherEdit.status, 404);
    const ownEdit = await request(`/api/posts/${postId}`, 'PATCH', { title: 'Updated integration post' }, ownerToken);
    assert.equal(ownEdit.status, 200);
    assert.equal(ownEdit.data.title, 'Updated integration post');

    const rootResponse = await request(`/api/posts/${postId}/comments`, 'POST', { content: 'Root comment' }, ownerToken);
    assert.equal(rootResponse.status, 201);
    const rootId = rootResponse.data.id!;
    const replyResponse = await request(`/api/posts/${postId}/comments`, 'POST', {
      content: 'Nested reply', parentId: rootId,
    }, otherToken);
    assert.equal(replyResponse.status, 201);
    const replyId = replyResponse.data.id!;

    const otherCommentEdit = await request(`/api/posts/${postId}/comments/${rootId}`, 'PATCH', { content: 'Unauthorized' }, otherToken);
    assert.equal(otherCommentEdit.status, 404);
    const ownerCommentEdit = await request(`/api/posts/${postId}/comments/${rootId}`, 'PATCH', { content: 'Edited root' }, ownerToken);
    assert.equal(ownerCommentEdit.status, 200);

    const deletedRoot = await request(`/api/posts/${postId}/comments/${rootId}`, 'DELETE', undefined, ownerToken);
    assert.equal(deletedRoot.status, 204);
    const thread = await request(`/api/posts/${postId}/comments`);
    const deletedNode = thread.data.items?.[0];
    assert.equal(deletedNode?.id, rootId);
    assert.equal(deletedNode?.deleted, true);
    assert.equal((deletedNode?.children as Array<Record<string, unknown>> | undefined)?.[0]?.id, replyId);

    const deletedPost = await request(`/api/posts/${postId}`, 'DELETE', undefined, ownerToken);
    assert.equal(deletedPost.status, 204);
    const hiddenPost = await request(`/api/posts/${postId}`);
    assert.equal(hiddenPost.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
  }
});
