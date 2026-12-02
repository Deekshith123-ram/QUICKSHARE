import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const args = process.argv.slice(2);
const platformArg = args.find((a) => a.startsWith('--platform='))?.split('=')[1] || 'audit';

function fail(message) {
  console.error(`[deps-audit] ERROR: ${message}`);
  process.exit(1);
}

const pkgPath = path.join(root, 'package.json');
const lockPath = path.join(root, 'package-lock.json');

if (!fs.existsSync(pkgPath)) {
  fail('package.json not found in workspace root.');
}
if (!fs.existsSync(lockPath)) {
  fail('package-lock.json is missing. A committed lockfile is required for reproducible npm ci builds.');
}

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
const lockPackages = lock.packages || {};

const tauriCliPkg = lockPackages['node_modules/@tauri-apps/cli'];
if (!tauriCliPkg || !tauriCliPkg.version) {
  fail('node_modules/@tauri-apps/cli is missing from package-lock.json.');
}

const tauriCliVersion = tauriCliPkg.version;
const requiredLockBindings = [
  { name: 'node_modules/@tauri-apps/cli-win32-x64-msvc', expectedVersion: tauriCliVersion },
  { name: 'node_modules/@tauri-apps/cli-darwin-arm64', expectedVersion: tauriCliVersion },
  { name: 'node_modules/@tauri-apps/cli-darwin-x64', expectedVersion: tauriCliVersion },
  { name: 'node_modules/@tauri-apps/cli-linux-x64-gnu', expectedVersion: tauriCliVersion },
  { name: 'node_modules/@rolldown/binding-win32-x64-msvc' },
  { name: 'node_modules/@rolldown/binding-darwin-arm64' },
  { name: 'node_modules/@rolldown/binding-darwin-x64' },
  { name: 'node_modules/@rolldown/binding-linux-x64-gnu' },
  { name: 'node_modules/@tailwindcss/oxide-win32-x64-msvc' },
  { name: 'node_modules/@tailwindcss/oxide-darwin-arm64' },
  { name: 'node_modules/@tailwindcss/oxide-darwin-x64' },
  { name: 'node_modules/@tailwindcss/oxide-linux-x64-gnu' },
];

for (const entry of requiredLockBindings) {
  const rec = lockPackages[entry.name];
  if (!rec || !rec.version) {
    fail(
      `Lockfile is missing optional platform package "${entry.name}". Repair package-lock.json cleanly across platforms without stripping optional dependencies.`
    );
  }
  if (entry.expectedVersion && rec.version !== entry.expectedVersion) {
    fail(
      `Version mismatch in package-lock.json: "${entry.name}" is ${rec.version}, expected ${entry.expectedVersion} to match @tauri-apps/cli.`
    );
  }
}

const requiredDeps = [
  '@capacitor/core',
  '@capacitor/cli',
  '@capacitor/android',
  '@capacitor/ios',
  '@tauri-apps/api',
  '@tauri-apps/cli',
  'react',
  'react-dom',
  'vite',
];

const allDeclaredDeps = {
  ...(pkg.dependencies || {}),
  ...(pkg.devDependencies || {}),
};

for (const dep of requiredDeps) {
  if (!allDeclaredDeps[dep]) {
    fail(`Required package "${dep}" is missing from package.json.`);
  }
  if (!lockPackages[`node_modules/${dep}`]) {
    fail(`Required package "${dep}" is missing from package-lock.json.`);
  }
}

if (platformArg !== 'audit') {
  const mustExistInstalled = [
    '@capacitor/core',
    '@capacitor/cli',
    'vite',
    'react',
  ];

  if (platformArg === 'android') {
    mustExistInstalled.push('@capacitor/android');
  } else if (platformArg === 'ios') {
    mustExistInstalled.push('@capacitor/ios');
  } else if (platformArg === 'windows') {
    mustExistInstalled.push('@tauri-apps/cli', '@tauri-apps/cli-win32-x64-msvc');
  } else if (platformArg === 'macos') {
    mustExistInstalled.push('@tauri-apps/cli');
    if (process.arch === 'arm64') {
      mustExistInstalled.push('@tauri-apps/cli-darwin-arm64');
    } else if (process.arch === 'x64') {
      mustExistInstalled.push('@tauri-apps/cli-darwin-x64');
    }
  }

  for (const mod of mustExistInstalled) {
    const modPkgPath = path.join(root, 'node_modules', mod, 'package.json');
    if (!fs.existsSync(modPkgPath)) {
      fail(
        `Missing installed dependency "${mod}" in node_modules for target "${platformArg}". Ensure "npm ci --include=optional --legacy-peer-deps" ran without omitting optional dependencies.`
      );
    }
  }
}

console.log(
  `[deps-audit] OK (${platformArg}): lockfile contains @tauri-apps/cli@${tauriCliVersion} and all required Windows, macOS, and Linux platform bindings.`
);
