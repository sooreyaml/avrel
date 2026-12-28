import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "@avrel/ui/primitives";
import type { AvrelTheme } from "@avrel/ui/controlled";
import { ThemeProvider, useAvrelTheme } from "@avrel/ui/theme-provider";

const AVREL_THEMES: readonly AvrelTheme[] = ["minimal", "studio", "terminal"];

const meta = {
  title: "Surfaces & Theme/ThemeProvider",
  component: ThemeProvider,
} satisfies Meta<typeof ThemeProvider>;
export default meta;
type Story = StoryObj<typeof meta>;

function Sample() {
  const { theme, resolvedMode } = useAvrelTheme();
  return (
    <div className="storybook-stack">
      <strong>
        {theme} / {resolvedMode}
      </strong>
      <p className="storybook-status">Components inherit the nearest theme provider.</p>
      <div className="storybook-controls">
        <Button>Primary action</Button>
      </div>
    </div>
  );
}

export const Default: Story = {
  render: (args) => (
    <ThemeProvider {...args} className="storybook-theme-sample">
      <Sample />
    </ThemeProvider>
  ),
};

export const AllPresets: Story = {
  render: () => (
    <div className="storybook-theme-grid">
      {AVREL_THEMES.flatMap((theme) =>
        (["light", "dark"] as const).map((mode) => (
          <ThemeProvider
            key={theme + mode}
            theme={theme}
            mode={mode}
            className="storybook-theme-sample"
          >
            <Sample />
          </ThemeProvider>
        )),
      )}
    </div>
  ),
};

export const CustomTokens: Story = {
  args: { tokens: { "--avrel-radius-md": "0px" } },
  render: (args) => (
    <ThemeProvider {...args} className="storybook-theme-sample">
      <Sample />
    </ThemeProvider>
  ),
};

function InteractiveTheme() {
  const { theme, resolvedMode, setTheme, setMode } = useAvrelTheme();
  return (
    <div className="storybook-stack">
      <Sample />
      <div className="storybook-controls">
        <Button
          onClick={() => {
            const index = AVREL_THEMES.indexOf(theme);
            setTheme(AVREL_THEMES[(index + 1) % AVREL_THEMES.length] ?? "minimal");
          }}
        >
          Next preset
        </Button>
        <Button onClick={() => setMode(resolvedMode === "dark" ? "light" : "dark")}>
          Toggle mode
        </Button>
      </div>
    </div>
  );
}

export const Interactive: Story = {
  render: () => (
    <ThemeProvider className="storybook-theme-sample">
      <InteractiveTheme />
    </ThemeProvider>
  ),
};

export const SystemMode: Story = {
  args: { mode: "system" },
  render: (args) => (
    <ThemeProvider {...args} className="storybook-theme-sample">
      <Sample />
    </ThemeProvider>
  ),
};
