import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { encryptSecrets } from '../cli/encryptSecrets';
import { generateKeys } from '../cli/generateKeys';
import { scrt } from '../index';

describe('scrt', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'scrt-'));
  const publicKeyPath = join(tempDir, 'keys', 'public.pem');
  const privateKeyPath = join(tempDir, 'keys', 'private.pem');

  let publicKey = '';
  let privateKey = '';

  beforeAll(async () => {
    await generateKeys({ publicKeyPath, privateKeyPath });
    publicKey = readFileSync(publicKeyPath, 'utf-8');
    privateKey = readFileSync(privateKeyPath, 'utf-8');
  });

  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  test('encrypts only string values and decrypts them back', () => {
    const original = {
      app: {
        token: 'secret-token',
        retries: 3,
        enabled: true,
        missing: null,
        items: ['alpha', 7, false, null, { nested: 'beta' }],
      },
      environment: 'production',
    };

    const encrypted = encryptSecrets(JSON.parse(JSON.stringify(original)), publicKey);
    const encryptedContent = JSON.parse(encrypted.content);

    expect(encrypted.keys).toEqual(
      expect.arrayContaining(['.app.token', '.app.items.0', '.app.items.4.nested', '.environment']),
    );
    expect(encryptedContent.app.token).toMatch(/^_e:v1:/);
    expect(encryptedContent.app.retries).toBe(3);
    expect(encryptedContent.app.enabled).toBe(true);
    expect(encryptedContent.app.missing).toBeNull();
    expect(encryptedContent.app.items[1]).toBe(7);
    expect(encryptedContent.app.items[2]).toBe(false);
    expect(encryptedContent.app.items[3]).toBeNull();

    const decrypted = scrt<typeof original>({ secrets: encrypted.content, privateKey });

    expect(decrypted).toEqual(original);
  });

  test('rejects tampered encrypted values', () => {
    const encrypted = encryptSecrets({ token: 'admin=false' }, publicKey);
    const encryptedContent = JSON.parse(encrypted.content);
    const parts = encryptedContent.token.slice(3).split(':');

    parts[4] = `${parts[4].slice(0, -1)}${parts[4].endsWith('0') ? '1' : '0'}`;
    encryptedContent.token = `_e:${parts.join(':')}`;

    expect(() => scrt({ secrets: JSON.stringify(encryptedContent), privateKey })).toThrow();
  });

  test('supports reading secrets and keys from files', () => {
    const original = {
      service: {
        apiKey: 'file-secret',
      },
    };
    const encrypted = encryptSecrets(JSON.parse(JSON.stringify(original)), publicKey);
    const secretsFile = join(tempDir, 'secrets.json');

    writeFileSync(secretsFile, encrypted.content);

    const decrypted = scrt<typeof original>({ secretsFile, privateKeyFile: privateKeyPath });

    expect(decrypted).toEqual(original);
  });

  test('creates parent directories for key files', async () => {
    const nestedPublicKeyPath = join(tempDir, 'nested', 'public', 'public.pem');
    const nestedPrivateKeyPath = join(tempDir, 'nested', 'private', 'private.pem');

    await generateKeys({
      publicKeyPath: nestedPublicKeyPath,
      privateKeyPath: nestedPrivateKeyPath,
    });

    expect(existsSync(nestedPublicKeyPath)).toBe(true);
    expect(existsSync(nestedPrivateKeyPath)).toBe(true);
  });
});
