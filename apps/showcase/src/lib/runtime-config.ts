export interface RuntimeConfig {
  backendUrl: string;
  storybookUrl: string;
  publicUrl: string;
  release: string;
}

export const EMPTY_RUNTIME_CONFIG: RuntimeConfig = {
  backendUrl: "",
  storybookUrl: "",
  publicUrl: "",
  release: "dev",
};
