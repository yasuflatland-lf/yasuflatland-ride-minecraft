import type { Drive, EngineCommand } from "../../src/domain/vehicle/drive";

export function propertyValue(
  commands: readonly EngineCommand[],
  name: string,
): number | boolean | string | undefined {
  const command = commands.find(
    (command) => command.type === "setProperty" && command.name === name,
  );
  return command?.type === "setProperty" ? command.value : undefined;
}

export class PropertyLog {
  private readonly values = new Map<string, number | boolean | string>();

  record(commands: readonly EngineCommand[]): string[] {
    const repeated: string[] = [];
    for (const command of commands) {
      if (command.type !== "setProperty") continue;
      if (Object.is(this.values.get(command.name), command.value))
        repeated.push(command.name);
      this.values.set(command.name, command.value);
    }
    return repeated;
  }

  value(name: string) {
    return this.values.get(name);
  }

  number(name: string): number {
    const value = this.value(name);
    if (typeof value !== "number")
      throw new Error(`Expected a numeric property for ${name}, got ${value}`);
    return value;
  }
}

/** Attach at construction so steps inside setup and simulation helpers count too. */
export function recordSteps(drive: Drive): PropertyLog {
  const log = new PropertyLog();
  const step = drive.step.bind(drive);
  drive.step = (raw, ctx) => {
    const result = step(raw, ctx);
    log.record(result.commands);
    return result;
  };
  return log;
}
