import { publicEncrypt, randomBytes, createCipheriv } from 'crypto';
import { ALGORITHM, ENCRYPTION_VERSION, GCM_IV_LENGTH } from '../constants';

const encrypt = (toEncrypt: string, publicKey: string) => {
  const secret = randomBytes(32);
  const encryptedSecret = publicEncrypt({ key: publicKey }, secret).toString('hex');

  const iv = randomBytes(GCM_IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, secret, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(toEncrypt, 'utf-8')), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENCRYPTION_VERSION}:${encryptedSecret}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString(
    'hex',
  )}`;
};

export const encryptSecrets = (config: object, publicKey: string) => {
  const keys: string[] = [];

  const encryptRecursive = (prefix: string, obj: any) => {
    if (!obj || typeof obj !== 'object') return;

    Object.keys(obj).forEach((key) => {
      if (obj[key] && typeof obj[key] === 'object') {
        encryptRecursive(`${prefix}.${key}`, obj[key]);
        return;
      }
      // Only string leaf values are part of the encryption contract.
      if (typeof obj[key] !== 'string' || obj[key].startsWith('_e:')) return;
      keys.push(`${prefix}.${key}`);
      obj[key] = `_e:${encrypt(obj[key], publicKey)}`;
    });
  };

  encryptRecursive('', config);
  return { content: JSON.stringify(config, null, 2), keys };
};
