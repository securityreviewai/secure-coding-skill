#!/usr/bin/env node
/**
 * Installer for the `secure-coding` Claude Code agent skill.
 *
 * Usage:
 *   npx @securityreviewai/secure-coding-skill              # install to ~/.claude/skills/secure-coding
 *   npx @securityreviewai/secure-coding-skill --project    # install to ./.claude/skills/secure-coding
 *   npx @securityreviewai/secure-coding-skill --dest PATH  # install to PATH/secure-coding
 *   npx @securityreviewai/secure-coding-skill --uninstall  # remove the installed skill
 *   npx @securityreviewai/secure-coding-skill --dry-run    # print what would happen, do nothing
 */

"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");

const SKILL_NAME = "secure-coding";
const SOURCE_DIR = path.resolve(__dirname, "..", "skills", SKILL_NAME);

function parseArgs(argv) {
  const args = {
    project: false,
    dest: null,
    uninstall: false,
    dryRun: false,
    postinstall: false,
    help: false,
    force: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "--project": args.project = true; break;
      case "--uninstall": args.uninstall = true; break;
      case "--dry-run": args.dryRun = true; break;
      case "--postinstall": args.postinstall = true; break;
      case "--force": args.force = true; break;
      case "-h":
      case "--help": args.help = true; break;
      case "--dest":
        args.dest = argv[++i];
        if (!args.dest) fail("--dest requires a path argument");
        break;
      default:
        if (a.startsWith("--dest=")) args.dest = a.slice("--dest=".length);
        else fail(`unknown argument: ${a}`);
    }
  }
  return args;
}

function fail(msg) {
  console.error(`error: ${msg}`);
  process.exit(1);
}

function printHelp() {
  console.log(`@securityreviewai/secure-coding-skill — install the secure-coding Claude agent skill

Usage:
  npx @securityreviewai/secure-coding-skill                 # install to ~/.claude/skills/${SKILL_NAME}
  npx @securityreviewai/secure-coding-skill --project       # install to ./.claude/skills/${SKILL_NAME}
  npx @securityreviewai/secure-coding-skill --dest <PATH>   # install to <PATH>/${SKILL_NAME}
  npx @securityreviewai/secure-coding-skill --uninstall     # remove the installed skill
  npx @securityreviewai/secure-coding-skill --dry-run       # print actions without performing them
  npx @securityreviewai/secure-coding-skill --force         # overwrite without prompting
  npx @securityreviewai/secure-coding-skill -h, --help      # show this help

After install, restart Claude Code (or reload your project) so it picks up the new skill.`);
}

function resolveTargetBase(args) {
  if (args.dest) return path.resolve(args.dest);
  if (args.project) return path.resolve(process.cwd(), ".claude", "skills");
  return path.join(os.homedir(), ".claude", "skills");
}

function copyRecursiveSync(src, dest, dryRun) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    if (!dryRun && !fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursiveSync(path.join(src, entry), path.join(dest, entry), dryRun);
    }
  } else if (stat.isFile()) {
    if (dryRun) {
      console.log(`  would copy: ${src} -> ${dest}`);
    } else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  }
}

function removeRecursiveSync(target, dryRun) {
  if (!fs.existsSync(target)) return;
  if (dryRun) {
    console.log(`  would remove: ${target}`);
    return;
  }
  fs.rmSync(target, { recursive: true, force: true });
}

function sanityCheckSource() {
  if (!fs.existsSync(SOURCE_DIR)) {
    fail(`source skill directory not found: ${SOURCE_DIR}`);
  }
  const skillMd = path.join(SOURCE_DIR, "SKILL.md");
  if (!fs.existsSync(skillMd)) {
    fail(`SKILL.md not found in source: ${skillMd}`);
  }
}

function isPostinstallContext(args) {
  // During `npm install <pkg>` as a dependency, npm_config_global is often empty
  // and we should NOT auto-install into the user's ~/.claude. Only run the
  // postinstall action when the user invokes directly via `npx`.
  if (!args.postinstall) return false;
  // Heuristic: env.npm_command === "install" means we're in an npm install lifecycle,
  // not a direct `npx` call. Skip.
  if (process.env.npm_command === "install") return true;
  return false;
}

async function confirmOverwrite(target) {
  if (!process.stdin.isTTY) return false;
  process.stdout.write(`Target exists: ${target}\nOverwrite? [y/N] `);
  return new Promise((resolve) => {
    process.stdin.setEncoding("utf8");
    process.stdin.once("data", (data) => {
      resolve(/^y(es)?$/i.test(data.trim()));
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) { printHelp(); return; }

  // When invoked via `npm install` as a dependency, don't touch the user's
  // global skills dir. Print a note instead.
  if (isPostinstallContext(args)) {
    console.log("@securityreviewai/secure-coding-skill installed as a dependency; skipping automatic install.");
    console.log("Run `npx @securityreviewai/secure-coding-skill` to install the skill into ~/.claude/skills/.");
    return;
  }

  sanityCheckSource();

  const base = resolveTargetBase(args);
  const target = path.join(base, SKILL_NAME);

  if (args.uninstall) {
    console.log(`Uninstalling skill from: ${target}`);
    removeRecursiveSync(target, args.dryRun);
    console.log(args.dryRun ? "(dry-run; nothing changed)" : "Done.");
    return;
  }

  console.log(`Installing ${SKILL_NAME} skill`);
  console.log(`  from: ${SOURCE_DIR}`);
  console.log(`  to:   ${target}`);

  if (fs.existsSync(target)) {
    if (!args.force && !args.dryRun) {
      const ok = await confirmOverwrite(target);
      if (!ok) { console.log("Aborted."); return; }
    }
    removeRecursiveSync(target, args.dryRun);
  }

  if (!args.dryRun) fs.mkdirSync(base, { recursive: true });
  copyRecursiveSync(SOURCE_DIR, target, args.dryRun);

  if (args.dryRun) {
    console.log("(dry-run; nothing changed)");
    return;
  }

  // Quick summary of what was installed.
  const refsDir = path.join(target, "references");
  let refCount = 0;
  if (fs.existsSync(refsDir)) {
    refCount = fs.readdirSync(refsDir).filter((f) => f.endsWith(".md")).length;
  }

  console.log(`\nInstalled. SKILL.md + ${refCount} framework reference file${refCount === 1 ? "" : "s"}.`);
  console.log("Restart Claude Code (or reload the project) to pick up the new skill.");
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
