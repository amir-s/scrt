import { generateKeys } from './generateKeys';
import { homedir } from 'os';
import path from 'path';
import * as readline from 'readline';
import fs from 'node:fs';
import c from 'ansi-colors';
import { encryptSecrets } from './encryptSecrets';

const args = process.argv.slice(2);

const exitWithError = (message: string) => {
  console.error(message);
  process.exit(1);
};

if (args.length === 0) {
  exitWithError('No arguments passed');
}

const command = args[0];

const createPrompts = () => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answers: string[] = [];
  const waiting: ((answer: string | null) => void)[] = [];
  let closed = false;

  rl.on('line', (answer) => {
    const resolve = waiting.shift();
    if (resolve) {
      resolve(answer);
      return;
    }
    answers.push(answer);
  });

  rl.on('close', () => {
    closed = true;
    while (waiting.length) {
      waiting.shift()(null);
    }
  });

  rl.on('SIGINT', () => {
    rl.close();
    process.exit(130);
  });

  const readAnswer = () =>
    new Promise<string | null>((resolve) => {
      const answer = answers.shift();
      if (answer !== undefined) {
        resolve(answer);
        return;
      }
      if (closed) {
        resolve(null);
        return;
      }
      waiting.push(resolve);
    });

  const ask = async (message: string, defaultValue?: string) => {
    const defaultHint = defaultValue ? ` (${defaultValue})` : '';
    process.stdout.write(`${message}${defaultHint} `);
    const answer = await readAnswer();
    if (answer === null) throw new Error('Input closed');
    return answer || defaultValue || '';
  };

  const input = async ({
    message,
    defaultValue,
    validate,
  }: {
    message: string;
    defaultValue?: string;
    validate?: (value: string) => true | string;
  }) => {
    while (true) {
      const value = await ask(message, defaultValue);
      const validationResult = validate ? validate(value) : true;

      if (validationResult === true) return value;
      console.error(validationResult);
    }
  };

  const confirm = async ({ message, defaultValue = false }: { message: string; defaultValue?: boolean }) => {
    const answer = (await ask(`${message} (${defaultValue ? 'Y/n' : 'y/N'})`)).trim().toLowerCase();
    if (!answer) return defaultValue;
    return answer === 'y' || answer === 'yes';
  };

  return {
    confirm,
    input,
    close: () => rl.close(),
  };
};

const main = async () => {
  if (command === 'keys') {
    const home = homedir();
    const prompts = createPrompts();

    try {
      const name = await prompts.input({
        message: 'What shall we call the key?',
        defaultValue: 'scrt',
      });

      const publicKeyPath = await prompts.input({
        message: 'Where shall we save the public key?',
        defaultValue: path.join(process.cwd(), `${name}.pem`),
        validate: (value) => {
          if (path.extname(value) !== '.pem') return 'File must have a .pem extension';
          if (fs.existsSync(value)) return 'File already exists';
          return true;
        },
      });

      const privateKeyPath = await prompts.input({
        message: 'Where shall we save the private key?',
        defaultValue: path.join(home, `.${name}.pem`),
        validate: (value) => {
          if (path.extname(value) !== '.pem') return 'File must have a .pem extension';
          if (fs.existsSync(value)) return 'File already exists';
          return true;
        },
      });

      console.info(c.gray(' > Generating keys...'));

      const privateKey = await generateKeys({
        publicKeyPath,
        privateKeyPath,
      });

      console.info(c.gray(' > Public key saved to'), c.green(publicKeyPath));
      console.info(c.gray(' > Private key saved to'), c.green(privateKeyPath));

      const showPrivateKey = await prompts.confirm({
        message: 'Would you like to see the private key?',
        defaultValue: false,
      });

      if (showPrivateKey) {
        console.info(c.gray(' > Private key:\n'));
        console.info(c.green(privateKey));
      }
    } finally {
      prompts.close();
    }
    return;
  }

  if (command === 'encrypt') {
    const file = args[1];
    const publicKeyFile = args[2];
    if (!file) {
      exitWithError('No file specified');
    }
    if (!publicKeyFile) {
      exitWithError('No public key file specified');
    }

    // Resolve against cwd so absolute inputs keep working and relative inputs stay predictable.
    const filePath = path.resolve(process.cwd(), file);
    if (!fs.existsSync(filePath)) {
      exitWithError('File does not exist');
    }

    const publicKeyPath = path.resolve(process.cwd(), publicKeyFile);
    if (!fs.existsSync(publicKeyPath)) {
      exitWithError('Public key does not exist');
    }

    const publicKey = fs.readFileSync(publicKeyPath, 'utf-8');
    const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

    const encrypted = encryptSecrets(content, publicKey);

    encrypted.keys.forEach((key) => {
      console.info(c.gray(' > Encrypted key'), c.green(key));
    });
    console.info();
    console.info(c.gray(' > Saving encrypted file...'), c.green(filePath));

    fs.writeFileSync(filePath, encrypted.content);
    return;
  }

  exitWithError(`Unknown command: ${command}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
