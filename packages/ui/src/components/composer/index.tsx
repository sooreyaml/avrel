"use client";

import {
  forwardRef,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { cn } from "../../lib/cn.js";
import { assignRef, useIsomorphicLayoutEffect } from "../../lib/hooks.js";
import { Button, Input, Textarea } from "../../primitives/controls.js";
import { Icon } from "../../primitives/icons.js";
import { commandName, SlashMenu, type SlashCommand } from "./slash-menu.js";

export type { SlashCommand } from "./slash-menu.js";

export interface AttachmentItem {
  id: string;
  name: string;
  size?: number;
  type?: string;
  status?: "ready" | "uploading" | "error";
  error?: string;
  file?: File;
  url?: string;
}

export interface ComposerPayload {
  content: string;
  attachments: AttachmentItem[];
}

export interface AttachmentRejection {
  file: File;
  reason: "too-large" | "too-many" | "invalid-type";
  message: string;
}

export interface ComposerProps extends Omit<
  HTMLAttributesForm,
  "onChange" | "onSubmit" | "onError" | "children"
> {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onSend: (payload: ComposerPayload) => void | Promise<void>;
  onStop?: () => void;
  isRunning?: boolean;
  slashCommands?: readonly SlashCommand[];
  onSlashCommand?: (command: SlashCommand) => void;
  attachments?: readonly AttachmentItem[];
  onAttach?: (files: File[]) => void;
  onRemoveAttachment?: (id: string) => void;
  onAttachmentReject?: (rejections: AttachmentRejection[]) => void;
  maxFiles?: number;
  maxFileSizeBytes?: number;
  accept?: string;
  disabled?: boolean;
  placeholder?: string;
  toolbarSlot?: ReactNode;
  submitOn?: "enter" | "mod-enter";
  label?: string;
  error?: string | null;
}

type HTMLAttributesForm = FormHTMLAttributes<HTMLFormElement>;

const EMPTY_ATTACHMENTS: readonly AttachmentItem[] = [];
const EMPTY_COMMANDS: readonly SlashCommand[] = [];
let attachmentCounter = 0;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function matchesAccept(file: File, accept: string | undefined): boolean {
  if (!accept) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept.split(",").some((entry) => {
    const rule = entry.trim().toLowerCase();
    if (!rule) return false;
    if (rule.startsWith(".")) return name.endsWith(rule);
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

export const Composer = forwardRef<HTMLFormElement, ComposerProps>(function Composer(
  {
    value: valueProp,
    defaultValue = "",
    onChange,
    onSend,
    onStop,
    isRunning = false,
    slashCommands = EMPTY_COMMANDS,
    onSlashCommand,
    attachments: attachmentsProp,
    onAttach,
    onRemoveAttachment,
    onAttachmentReject,
    maxFiles = 5,
    maxFileSizeBytes = 10 * 1024 * 1024,
    accept,
    disabled = false,
    placeholder = "Send a message…",
    toolbarSlot,
    submitOn = "enter",
    label = "Message",
    error = null,
    className,
    ...rest
  },
  ref,
) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [internalAttachments, setInternalAttachments] =
    useState<readonly AttachmentItem[]>(EMPTY_ATTACHMENTS);
  const value = valueProp ?? internalValue;
  const attachments = attachmentsProp ?? internalAttachments;
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [rejections, setRejections] = useState<AttachmentRejection[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const dragDepth = useRef(0);
  const listId = useId();
  const hintId = useId();
  const errorId = useId();

  const latest = useRef({ value, attachments });
  useIsomorphicLayoutEffect(() => {
    latest.current = { value, attachments };
  });

  const setFormRef = useCallback(
    (node: HTMLFormElement | null) => {
      formRef.current = node;
      assignRef(ref, node);
    },
    [ref],
  );

  useIsomorphicLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    if (textarea.scrollHeight > 0) textarea.style.height = `${textarea.scrollHeight}px`;
  }, [value]);

  useIsomorphicLayoutEffect(() => {
    const form = formRef.current;
    if (!form || typeof ResizeObserver === "undefined") return;
    const parent = form.parentElement;
    if (!parent) return;
    const update = () =>
      parent.style.setProperty("--avrel-bottom-bar-height", `${form.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(form);
    return () => {
      observer.disconnect();
      parent.style.removeProperty("--avrel-bottom-bar-height");
    };
  }, []);

  const slashMatch = /^\/([^\s]*)$/.exec(value);
  const filteredCommands = useMemo(() => {
    if (!slashMatch) return EMPTY_COMMANDS;
    const query = (slashMatch[1] ?? "").toLowerCase();
    return slashCommands.filter(
      (command) =>
        commandName(command).toLowerCase().includes(query) ||
        (command.description?.toLowerCase().includes(query) ?? false),
    );
    // slashMatch is derived from value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, slashCommands]);

  const menuOpen =
    !disabled && slashMatch !== null && filteredCommands.length > 0 && dismissedFor !== value;
  const safeActiveIndex =
    filteredCommands[activeIndex] && !filteredCommands[activeIndex]?.disabled
      ? activeIndex
      : Math.max(
          0,
          filteredCommands.findIndex((command) => !command.disabled),
        );

  const setValue = (next: string) => {
    if (valueProp === undefined) setInternalValue(next);
    setDismissedFor(null);
    setActiveIndex(0);
    onChange?.(next);
  };

  const selectCommand = (command: SlashCommand) => {
    if (command.disabled) return;
    setValue(`/${commandName(command)} `);
    onSlashCommand?.(command);
    textareaRef.current?.focus();
  };

  const uploading = attachments.some((attachment) => attachment.status === "uploading");
  const attachmentFailed = attachments.some((attachment) => attachment.status === "error");
  const hasContent = value.trim().length > 0 || attachments.length > 0;
  const canSend =
    !disabled && !isRunning && !sending && !uploading && !attachmentFailed && hasContent;

  const clearAfterSend = (sentValue: string, sentAttachments: readonly AttachmentItem[]) => {
    if (latest.current.value === sentValue) {
      if (valueProp === undefined) setInternalValue("");
      onChange?.("");
    }
    const sentIds = new Set(sentAttachments.map((attachment) => attachment.id));
    if (attachmentsProp === undefined) {
      setInternalAttachments((current) => current.filter((item) => !sentIds.has(item.id)));
    }
    for (const attachment of sentAttachments) {
      if (attachmentsProp !== undefined) onRemoveAttachment?.(attachment.id);
    }
  };

  const submit = () => {
    if (!canSend || sendingRef.current) return;
    const sentValue = value;
    const sentAttachments = attachments;
    setSendError(null);
    setRejections([]);
    try {
      const result = onSend({ content: sentValue.trim(), attachments: [...sentAttachments] });
      if (result && typeof (result as Promise<void>).then === "function") {
        sendingRef.current = true;
        setSending(true);
        void Promise.resolve(result)
          .then(() => clearAfterSend(sentValue, sentAttachments))
          .catch((reason: unknown) => {
            setSendError(
              reason instanceof Error
                ? reason.message
                : "Unable to send message. Your draft was kept.",
            );
          })
          .finally(() => {
            sendingRef.current = false;
            setSending(false);
          });
      } else {
        clearAfterSend(sentValue, sentAttachments);
      }
    } catch (reason) {
      setSendError(
        reason instanceof Error ? reason.message : "Unable to send message. Your draft was kept.",
      );
    }
  };

  const moveActive = (direction: 1 | -1) => {
    const count = filteredCommands.length;
    for (let step = 1; step <= count; step++) {
      const index = (safeActiveIndex + direction * step + count * step) % count;
      if (!filteredCommands[index]?.disabled) {
        setActiveIndex(index);
        return;
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (menuOpen) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        moveActive(event.key === "ArrowDown" ? 1 : -1);
        return;
      }
      if (event.key === "Enter" && !event.shiftKey) {
        const command = filteredCommands[safeActiveIndex];
        if (command && !command.disabled) {
          event.preventDefault();
          selectCommand(command);
          return;
        }
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setDismissedFor(value);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      const modified = event.metaKey || event.ctrlKey;
      if (submitOn === "enter" || modified) {
        event.preventDefault();
        submit();
      }
    }
  };

  const addFiles = (files: File[]) => {
    if (disabled || files.length === 0) return;
    const accepted: File[] = [];
    const rejected: AttachmentRejection[] = [];
    let count = attachments.length;
    for (const file of files) {
      if (file.size > maxFileSizeBytes) {
        rejected.push({
          file,
          reason: "too-large",
          message: `${file.name} exceeds the ${formatSize(maxFileSizeBytes)} file size limit.`,
        });
      } else if (!matchesAccept(file, accept)) {
        rejected.push({
          file,
          reason: "invalid-type",
          message: `${file.name} is not a supported file type.`,
        });
      } else if (count >= maxFiles) {
        rejected.push({
          file,
          reason: "too-many",
          message: `${file.name} was not attached. You can attach up to ${maxFiles} files.`,
        });
      } else {
        accepted.push(file);
        count++;
      }
    }
    setRejections(rejected);
    if (rejected.length > 0) onAttachmentReject?.(rejected);
    if (accepted.length > 0) {
      if (attachmentsProp === undefined) {
        const added = accepted.map((file): AttachmentItem => {
          attachmentCounter++;
          return {
            id: `attachment-${attachmentCounter}`,
            name: file.name,
            size: file.size,
            type: file.type,
            status: "ready",
            file,
          };
        });
        setInternalAttachments((current) => [...current, ...added]);
      }
      onAttach?.(accepted);
    }
  };

  const removeAttachment = (id: string) => {
    if (attachmentsProp === undefined) {
      setInternalAttachments((current) => current.filter((item) => item.id !== id));
    }
    onRemoveAttachment?.(id);
  };

  const hasFiles = (event: DragEvent) =>
    Array.from(event.dataTransfer?.types ?? []).includes("Files");

  const state = disabled
    ? "disabled"
    : dragOver
      ? "drag-over"
      : menuOpen
        ? "slash-menu-open"
        : uploading
          ? "uploading"
          : isRunning
            ? "running"
            : value.length > 0 || attachments.length > 0
              ? "composing"
              : "idle";

  const visibleError = error ?? sendError;
  const attachmentsEnabled = maxFiles > 0;

  return (
    <form
      {...rest}
      ref={setFormRef}
      className={cn("avrel-composer", className)}
      data-avrel-component="composer"
      data-state={state}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onDragEnter={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        if (disabled || !attachmentsEnabled) return;
        dragDepth.current++;
        setDragOver(true);
      }}
      onDragOver={(event) => {
        if (hasFiles(event)) event.preventDefault();
      }}
      onDragLeave={(event) => {
        if (!hasFiles(event)) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragOver(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragOver(false);
        if (attachmentsEnabled) addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {menuOpen ? (
        <SlashMenu
          id={listId}
          commands={filteredCommands}
          activeIndex={safeActiveIndex}
          onSelect={selectCommand}
          onActiveChange={setActiveIndex}
        />
      ) : null}

      {attachments.length > 0 ? (
        <ul className="avrel-composer__attachments" aria-label="Attachments">
          {attachments.map((attachment) => (
            <li
              key={attachment.id}
              className="avrel-composer__attachment"
              data-status={attachment.status ?? "ready"}
            >
              <Icon name="file" />
              <span className="avrel-composer__attachment-name" title={attachment.name}>
                {attachment.name}
              </span>
              <span className="avrel-composer__attachment-meta">
                {attachment.status === "uploading"
                  ? "Uploading…"
                  : attachment.status === "error"
                    ? (attachment.error ?? "Upload failed")
                    : attachment.size !== undefined
                      ? formatSize(attachment.size)
                      : null}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${attachment.name}`}
                disabled={disabled || sending}
                onClick={() => removeAttachment(attachment.id)}
              >
                <Icon name="close" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      <Textarea
        ref={textareaRef}
        className="avrel-composer__textarea"
        aria-label={label}
        aria-describedby={`${hintId}${visibleError || rejections.length ? ` ${errorId}` : ""}`}
        aria-autocomplete={slashCommands.length > 0 ? "list" : undefined}
        aria-controls={menuOpen ? listId : undefined}
        aria-activedescendant={menuOpen ? `${listId}-option-${safeActiveIndex}` : undefined}
        value={value}
        rows={1}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={(event) => {
          const files = Array.from(event.clipboardData?.files ?? []);
          if (files.length > 0 && attachmentsEnabled) {
            event.preventDefault();
            addFiles(files);
          }
        }}
      />

      {dragOver ? (
        <div className="avrel-composer__drop" aria-hidden="true">
          Drop files to attach
        </div>
      ) : null}

      {visibleError || rejections.length > 0 ? (
        <div id={errorId} className="avrel-composer__error" role="alert">
          {visibleError ? <div>{visibleError}</div> : null}
          {rejections.map((rejection, index) => (
            <div key={index}>{rejection.message}</div>
          ))}
        </div>
      ) : null}

      <div className="avrel-composer__toolbar">
        <div className="avrel-composer__tools">
          {attachmentsEnabled ? (
            <>
              <Input
                ref={fileInputRef}
                type="file"
                className="avrel-composer__file-input"
                multiple={maxFiles > 1}
                accept={accept}
                disabled={disabled}
                hidden
                tabIndex={-1}
                aria-label="Choose attachments"
                onChange={(event) => {
                  addFiles(Array.from(event.target.files ?? []));
                  event.target.value = "";
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Attach files"
                disabled={disabled || sending}
                onClick={() => fileInputRef.current?.click()}
              >
                <Icon name="attach" />
              </Button>
            </>
          ) : null}
          {toolbarSlot}
        </div>
        <span id={hintId} className="avrel-composer__hint">
          {submitOn === "mod-enter" ? "Ctrl/⌘ + Enter to send" : "Enter to send"} · Shift + Enter
          for a new line
        </span>
        {isRunning ? (
          <Button
            key="stop"
            variant="primary"
            size="icon"
            aria-label="Stop generating"
            disabled={disabled}
            onClick={() => onStop?.()}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onStop?.();
              }
            }}
          >
            <Icon name="stop" />
          </Button>
        ) : (
          <Button
            key="send"
            type="submit"
            variant="primary"
            size="icon"
            aria-label="Send message"
            disabled={!canSend}
          >
            <Icon name="send" />
          </Button>
        )}
      </div>
    </form>
  );
});
