export function checkFile(
  file: string,
  text: string | undefined,
  config?: {
    heavyBuilders: {
      name: string;
      replacement: string;
      allowedFiles: string[];
    }[];
    launches: Record<
      string,
      { count: number; reason: "cli" | "support" | "existing" }
    >;
  },
): string[];
