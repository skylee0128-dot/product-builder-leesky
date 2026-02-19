import fs from 'node:fs';
import path from 'node:path';
import { ModuleType } from '@prisma/client';

export type Playbook = {
  module: ModuleType;
  title: string;
  rules: string[];
};

export function loadPlaybook(moduleType: ModuleType): Playbook {
  const filePath = path.join(process.cwd(), 'playbooks', `${moduleType}.json`);
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Playbook;
}
