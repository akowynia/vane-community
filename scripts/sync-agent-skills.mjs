import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentFile = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(currentFile), '..');

const canonicalAgentsDoc = path.join(rootDir, 'AGENTS.md');
const canonicalSkillsDir = path.join(rootDir, '.agents', 'skills');

const targetInstructionFiles = [
  {
    path: path.join(rootDir, 'CLAUDE.md'),
    banner:
      '<!-- Generated from AGENTS.md via yarn skills:sync. Do not edit manually. -->\n\n',
  },
  {
    path: path.join(rootDir, '.github', 'copilot-instructions.md'),
    banner:
      '<!-- Generated from AGENTS.md via yarn skills:sync. Do not edit manually. -->\n\n',
  },
];

const targetSkillDirs = [
  path.join(rootDir, '.claude', 'skills'),
  path.join(rootDir, '.factory', 'skills'),
  path.join(rootDir, '.gemini', 'skills'),
  path.join(rootDir, '.github', 'skills'),
];

const isCheckMode = process.argv.includes('--check');

function normalizeLineEndings(content) {
  return content.replace(/\r\n/g, '\n');
}

function validateSkillFrontmatter(skillDirName, rawContent) {
  const normalized = normalizeLineEndings(rawContent);
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) {
    throw new Error(
      `Skill "${skillDirName}" is missing required YAML frontmatter.`,
    );
  }
  const frontmatter = match[1];
  const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
  const descMatch = frontmatter.match(/^description:\s*(.+)$/m);

  if (!nameMatch || !nameMatch[1].trim()) {
    throw new Error(`Skill "${skillDirName}" frontmatter is missing "name".`);
  }
  const parsedName = nameMatch[1].trim().replace(/^['"]|['"]$/g, '');
  if (parsedName !== skillDirName) {
    throw new Error(
      `Skill directory "${skillDirName}" does not match frontmatter name "${parsedName}".`,
    );
  }
  if (!descMatch || !descMatch[1].trim()) {
    throw new Error(
      `Skill "${skillDirName}" frontmatter is missing "description".`,
    );
  }
}

function collectFilesRecursively(baseDir, currentDir = baseDir) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results = [];

  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(
        `Symlinks are not allowed inside skill directories: ${entry.name}`,
      );
    }
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(baseDir, fullPath));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, fullPath));
    }
  }

  return results.sort();
}

function syncInstructionFiles(sourceContent, mismatches) {
  const normalizedSource = normalizeLineEndings(sourceContent);

  for (const target of targetInstructionFiles) {
    const expected = `${target.banner}${normalizedSource}`;
    const exists = fs.existsSync(target.path);
    const current = exists
      ? normalizeLineEndings(fs.readFileSync(target.path, 'utf-8'))
      : null;

    if (current !== expected) {
      if (isCheckMode) {
        mismatches.push(
          `Instruction file out of sync: ${path.basename(target.path)}`,
        );
      } else {
        fs.mkdirSync(path.dirname(target.path), { recursive: true });
        fs.writeFileSync(target.path, expected, 'utf-8');
      }
    }
  }
}

function syncSkillDirectories(skillNames, sourceFilesBySkill, mismatches) {
  for (const targetRoot of targetSkillDirs) {
    if (!isCheckMode) {
      fs.mkdirSync(targetRoot, { recursive: true });
    }

    if (fs.existsSync(targetRoot)) {
      const existingEntries = fs.readdirSync(targetRoot, {
        withFileTypes: true,
      });
      for (const entry of existingEntries) {
        if (!skillNames.includes(entry.name)) {
          if (isCheckMode) {
            mismatches.push(
              `Unexpected stale skill entry "${entry.name}" in ${path.relative(rootDir, targetRoot)}`,
            );
          } else {
            fs.rmSync(path.join(targetRoot, entry.name), {
              recursive: true,
              force: true,
            });
          }
        }
      }
    }

    for (const skillName of skillNames) {
      const sourceSkillDir = path.join(canonicalSkillsDir, skillName);
      const targetSkillDir = path.join(targetRoot, skillName);
      const expectedFiles = sourceFilesBySkill.get(skillName) || [];

      if (fs.existsSync(targetSkillDir)) {
        const existingFiles = collectFilesRecursively(targetSkillDir);
        for (const existingRel of existingFiles) {
          if (!expectedFiles.includes(existingRel)) {
            if (isCheckMode) {
              mismatches.push(
                `Unexpected stale file "${existingRel}" in ${skillName}`,
              );
            } else {
              fs.rmSync(path.join(targetSkillDir, existingRel), {
                force: true,
              });
            }
          }
        }
      }

      for (const relFile of expectedFiles) {
        const srcFile = path.join(sourceSkillDir, relFile);
        const destFile = path.join(targetSkillDir, relFile);
        const srcContent = normalizeLineEndings(
          fs.readFileSync(srcFile, 'utf-8'),
        );
        const destContent = fs.existsSync(destFile)
          ? normalizeLineEndings(fs.readFileSync(destFile, 'utf-8'))
          : null;

        if (destContent !== srcContent) {
          if (isCheckMode) {
            mismatches.push(
              `Skill file out of sync: ${skillName} (${relFile})`,
            );
          } else {
            fs.mkdirSync(path.dirname(destFile), { recursive: true });
            fs.writeFileSync(destFile, srcContent, 'utf-8');
          }
        }
      }
    }
  }
}

function main() {
  if (!fs.existsSync(canonicalAgentsDoc)) {
    throw new Error('Missing root AGENTS.md file.');
  }
  if (!fs.existsSync(canonicalSkillsDir)) {
    throw new Error('Missing canonical .agents skills directory.');
  }

  const agentsContent = fs.readFileSync(canonicalAgentsDoc, 'utf-8');
  const skillEntries = fs.readdirSync(canonicalSkillsDir, {
    withFileTypes: true,
  });

  const skillNames = skillEntries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (skillNames.length === 0) {
    throw new Error('No canonical skills found.');
  }

  const sourceFilesBySkill = new Map();
  for (const skillName of skillNames) {
    const skillDir = path.join(canonicalSkillsDir, skillName);
    const skillDocPath = path.join(skillDir, 'SKILL.md');
    if (!fs.existsSync(skillDocPath)) {
      throw new Error(`Missing SKILL.md for skill "${skillName}".`);
    }
    const skillDoc = fs.readFileSync(skillDocPath, 'utf-8');
    validateSkillFrontmatter(skillName, skillDoc);
    sourceFilesBySkill.set(skillName, collectFilesRecursively(skillDir));
  }

  const mismatches = [];
  syncInstructionFiles(agentsContent, mismatches);
  syncSkillDirectories(skillNames, sourceFilesBySkill, mismatches);

  if (isCheckMode && mismatches.length > 0) {
    console.error('Agent skills synchronization check failed:');
    for (const issue of mismatches) {
      console.error(`- ${issue}`);
    }
    console.error('Run "yarn skills:sync" to synchronize generated targets.');
    process.exit(1);
  }

  console.log(
    isCheckMode
      ? `Verified ${skillNames.length} skills across all agent targets.`
      : `Synchronized ${skillNames.length} skills across all agent targets.`,
  );
}

main();
