import fs from 'node:fs';
import path from 'node:path';

const cliPath = path.resolve(process.cwd(), 'dist/cli/cli.js');
if (fs.existsSync(cliPath)) {
  try {
    fs.chmodSync(cliPath, 0o755);
  } catch {
    // Windows does not require POSIX execute bit
  }
}
