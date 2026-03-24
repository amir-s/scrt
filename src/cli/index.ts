import { generateKeys } from './generateKeys';
import { homedir } from 'os';
import path from 'path';
import inquirer from 'inquirer';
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

const main = async () => {
  if (command === 'keys') {
    const home = homedir();

    const response = await inquirer.prompt([
      {
        type: 'input',
        name: 'name',
        message: 'What shall we call the key?',
        default: 'scrt',
      },
      {
        type: 'input',
        name: 'publicKeyPath',
        message: 'Where shall we save the public key?',
        default: ({ name }) => path.join(process.cwd(), `${name}.pem`),
        validate: (value) => {
          if (path.extname(value) !== '.pem') return 'File must have a .pem extension';
          if (fs.existsSync(value)) return 'File already exists';
          return true;
        },
      },
      {
        type: 'input',
        name: 'privateKeyPath',
        message: 'Where shall we save the private key?',
        default: ({ name }) => path.join(home, `.${name}.pem`),
        validate: (value) => {
          if (path.extname(value) !== '.pem') return 'File must have a .pem extension';
          if (fs.existsSync(value)) return 'File already exists';
          return true;
        },
      },
    ]);

    console.info(c.gray(' > Generating keys...'));

    const privateKey = await generateKeys({
      publicKeyPath: response.publicKeyPath,
      privateKeyPath: response.privateKeyPath,
    });

    console.info(c.gray(' > Public key saved to'), c.green(response.publicKeyPath));
    console.info(c.gray(' > Private key saved to'), c.green(response.privateKeyPath));

    const { showPrivateKey } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'showPrivateKey',
        message: 'Would you like to see the private key?',
        default: false,
      },
    ]);

    if (showPrivateKey) {
      console.info(c.gray(' > Private key:\n'));
      console.info(c.green(privateKey));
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
