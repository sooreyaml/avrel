import type { Preview } from "@storybook/react";
import type { AvrelTheme } from "@avrel/ui/controlled";
import { ThemeProvider } from "@avrel/ui/theme-provider";
import "@avrel/ui/styles.css";
import "./preview.css";

const preview: Preview = {
  globalTypes: {
    theme: {
      description: "Avrel theme preset",
      toolbar: {
        title: "Theme",
        icon: "paintbrush",
        items: [
          { value: "minimal", title: "Minimal" },
          { value: "studio", title: "Studio" },
          { value: "terminal", title: "Terminal" },
        ],
        dynamicTitle: true,
      },
    },
    mode: {
      description: "Color mode",
      toolbar: {
        title: "Mode",
        icon: "mirror",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "minimal", mode: "light" },
  parameters: {
    layout: "fullscreen",
    controls: { expanded: true },
    a11y: { options: { iframes: false } },
    options: {
      storySort: {
        order: ["Foundations", "Layer 1", "Layer 2", "Layer 3", "Layer 4", "Fixtures"],
      },
    },
    viewport: {
      viewports: {
        mobile: {
          name: "Mobile 375px",
          styles: { width: "375px", height: "667px" },
          type: "mobile",
        },
        tablet: {
          name: "Tablet 768px",
          styles: { width: "768px", height: "1024px" },
          type: "tablet",
        },
        desktop: {
          name: "Desktop 1440px",
          styles: { width: "1440px", height: "900px" },
          type: "desktop",
        },
      },
    },
  },
  decorators: [
    (Story, context) => {
      const raw = context.globals["theme"];
      const theme: AvrelTheme = raw === "studio" || raw === "terminal" ? raw : "minimal";
      const mode = context.globals["mode"] === "dark" ? "dark" : "light";
      return (
        <ThemeProvider theme={theme} mode={mode} scope="document" className="storybook-canvas">
          <div className="storybook-frame">
            <Story />
          </div>
        </ThemeProvider>
      );
    },
  ],
};
export default preview;
