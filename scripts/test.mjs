import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const virtualEnvPython = process.platform === "win32"
  ? ".venv/Scripts/python.exe"
  : ".venv/bin/python";
const python = process.env.PYTHON
  || (existsSync(virtualEnvPython) ? resolve(virtualEnvPython) : "python");

run(process.execPath, ["node_modules/vitest/vitest.mjs", "run"]);
run(python, ["-m", "unittest", "-v"]);

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
