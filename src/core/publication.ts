import { createHash, randomUUID } from "node:crypto";
import { linkSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

const GENERATION_FILE = ".publication-source";

/** Hashes the exact bytes of the round's saved diff.patch. */
export function patchHash(patch: Buffer): string {
  return createHash("sha256").update(patch).digest("hex");
}

/**
 * Issues the source ID that a producer keeps from before it reads the patch
 * until it publishes. The marker lives with the round and dies with it.
 */
export function issueSource(dir: string): string {
  const marker = path.join(dir, GENERATION_FILE);
  if (!readOptional(marker)) {
    const temporary = `${marker}-${randomUUID()}.tmp`;
    writeFileSync(temporary, randomUUID(), { flag: "wx" });
    try {
      // Link a complete marker without overwriting one issued by another producer.
      linkSync(temporary, marker);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    } finally {
      removeTemporary(temporary);
    }
  }
  return readSource(dir).id;
}

function readSource(dir: string) {
  const round = realpathSync(dir);
  const generation = readFileSync(path.join(round, GENERATION_FILE), "utf8");
  const patch = readFileSync(path.join(round, "diff.patch"));
  const identity = createHash("sha256").update(round).update("\0").update(generation).digest("hex");
  return { id: `${identity}:${patchHash(patch)}`, patch };
}

/** Reads the patch only if this is still the target, round, and patch the producer named. */
export function publicationPatch(dir: string, sourceId: string): Buffer {
  try {
    const source = readSource(dir);
    if (source.id === sourceId) return source.patch;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  throw new Error("publication source does not match this review round and patch");
}

/**
 * Publishes a whole file. The temporary file lives in the same round: if a
 * fresh review retires the round after validation, it also removes the file
 * we would have renamed.
 */
export function publishArtifact(
  dir: string,
  sourceId: string,
  target: string,
  content: string,
  options: { beforeReplace?: () => void; createOnly?: boolean } = {},
): void {
  const temporary = path.join(dir, `.${path.basename(target)}-${randomUUID()}.tmp`);
  writeFileSync(temporary, content, { flag: "wx" });
  try {
    publicationPatch(dir, sourceId);
    options.beforeReplace?.();
    if (options.createOnly) {
      try {
        linkSync(temporary, target);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    } else {
      renameSync(temporary, target);
    }
  } finally {
    removeTemporary(temporary);
  }
}

/** Reads a file, treating only a missing file as absent. */
export function readOptional(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/** Removes a temporary file if it still exists. */
export function removeTemporary(file: string): void {
  try {
    unlinkSync(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
