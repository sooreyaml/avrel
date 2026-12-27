"use client";

import { forwardRef } from "react";

export interface SlashCommand {
  /** Command name, with or without the leading slash. */
  name: string;
  description?: string;
  disabled?: boolean;
}

export interface SlashMenuProps {
  id: string;
  commands: readonly SlashCommand[];
  activeIndex: number;
  onSelect: (command: SlashCommand) => void;
  onActiveChange?: (index: number) => void;
}

export function commandName(command: SlashCommand): string {
  return command.name.replace(/^\//, "");
}

export const SlashMenu = forwardRef<HTMLUListElement, SlashMenuProps>(function SlashMenu(
  { id, commands, activeIndex, onSelect, onActiveChange },
  ref,
) {
  return (
    <ul
      ref={ref}
      id={id}
      role="listbox"
      aria-label="Slash commands"
      className="avrel-slash-menu"
      data-avrel-component="slash-menu"
      data-state="open"
    >
      {commands.map((command, index) => (
        // Keyboard selection is handled by the textarea through aria-activedescendant.
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events
        <li
          key={command.name}
          id={`${id}-option-${index}`}
          role="option"
          aria-selected={index === activeIndex}
          aria-disabled={command.disabled || undefined}
          className="avrel-slash-menu__option"
          data-active={index === activeIndex ? "true" : "false"}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => {
            if (!command.disabled) onActiveChange?.(index);
          }}
          onClick={() => {
            if (!command.disabled) onSelect(command);
          }}
        >
          <span className="avrel-slash-menu__name">/{commandName(command)}</span>
          {command.description ? (
            <span className="avrel-slash-menu__description">{command.description}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
});
