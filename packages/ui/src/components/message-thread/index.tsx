"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import {
  forwardRef,
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";

import { cn } from "../../lib/cn.js";
import { assignRef, useIsomorphicLayoutEffect } from "../../lib/hooks.js";
import { Button } from "../../primitives/controls.js";
import { Icon } from "../../primitives/icons.js";
import { CopyButton } from "../../primitives/surface.js";
import { StreamingMessage, type AvrelCitation } from "../streaming-message/index.js";

export interface AvrelMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  runId?: string | null;
  status?: "streaming" | "complete";
  citations?: readonly AvrelCitation[];
  error?: string | null;
  createdAt?: string | null;
}

export type AvrelConnectionStatus =
  "idle" | "connecting" | "open" | "reconnecting" | "degraded" | "closed" | "error";

export interface MessageThreadProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  messages: readonly AvrelMessage[];
  /** Force virtualization on or off. By default it activates above `virtualizeThreshold`. */
  virtualize?: boolean;
  virtualizeThreshold?: number;
  autoScroll?: boolean;
  isStreaming?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  connectionStatus?: AvrelConnectionStatus;
  onReconnect?: () => void;
  emptyState?: ReactNode;
  renderMessage?: (message: AvrelMessage) => ReactNode;
  renderTurnAccessory?: (runId: string) => ReactNode;
  onCitationClick?: (citationId: string) => void;
  onRetryMessage?: (message: AvrelMessage) => void;
  estimateMessageSize?: number;
}

export const SCROLL_DETACH_THRESHOLD = 48;

const connectionMessages: Record<AvrelConnectionStatus, string | null> = {
  idle: null,
  connecting: "Connecting…",
  open: null,
  reconnecting: "Reconnecting…",
  degraded: "Connection is unstable…",
  closed: "Disconnected.",
  error: "Connection lost.",
};

interface RowProps {
  message: AvrelMessage;
  accessoryRunId: string | null;
  renderMessage: MessageThreadProps["renderMessage"];
  renderTurnAccessory: MessageThreadProps["renderTurnAccessory"];
  onCitationClick: MessageThreadProps["onCitationClick"];
  onRetryMessage: MessageThreadProps["onRetryMessage"];
}

const MessageRow = memo(function MessageRow({
  message,
  accessoryRunId,
  renderMessage,
  renderTurnAccessory,
  onCitationClick,
  onRetryMessage,
}: RowProps) {
  return (
    <div
      className="avrel-message-thread__message"
      data-message-id={message.id}
      data-role={message.role}
    >
      {renderMessage ? (
        renderMessage(message)
      ) : (
        <>
          <div className="avrel-message-thread__author">
            {message.role === "user" ? "You" : message.role === "system" ? "System" : "Assistant"}
          </div>
          <StreamingMessage
            content={message.content}
            isStreaming={message.status === "streaming"}
            {...(message.citations ? { citations: message.citations } : {})}
            {...(onCitationClick ? { onCitationClick } : {})}
            {...(message.error ? { error: message.error } : {})}
            {...(onRetryMessage ? { onRetry: () => onRetryMessage(message) } : {})}
          />
          {message.role === "assistant" && message.status !== "streaming" && message.content ? (
            <div className="avrel-message-thread__row-actions">
              <CopyButton getText={() => message.content} label="Copy message" iconOnly />
              {onRetryMessage ? (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Retry response"
                  title="Retry"
                  onClick={() => onRetryMessage(message)}
                >
                  <Icon name="refresh" size={14} />
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
      {accessoryRunId !== null && renderTurnAccessory ? (
        <div className="avrel-message-thread__accessory">{renderTurnAccessory(accessoryRunId)}</div>
      ) : null}
    </div>
  );
});

function distanceFromBottom(element: HTMLElement): number {
  return element.scrollHeight - element.scrollTop - element.clientHeight;
}

export const MessageThread = forwardRef<HTMLDivElement, MessageThreadProps>(function MessageThread(
  {
    messages,
    virtualize,
    virtualizeThreshold = 100,
    autoScroll = true,
    isStreaming = false,
    loading = false,
    error = null,
    onRetry,
    connectionStatus = "open",
    onReconnect,
    emptyState,
    renderMessage,
    renderTurnAccessory,
    onCitationClick,
    onRetryMessage,
    estimateMessageSize = 112,
    className,
    ...rest
  },
  forwardedRef,
) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const followingRef = useRef(autoScroll);
  const previousTop = useRef(0);
  const [scrolledUp, setScrolledUp] = useState(false);
  const isVirtualized = virtualize ?? messages.length > virtualizeThreshold;

  const setViewport = useCallback(
    (node: HTMLDivElement | null) => {
      viewportRef.current = node;
      assignRef(forwardedRef, node);
    },
    [forwardedRef],
  );

  const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>({
    count: isVirtualized ? messages.length : 0,
    getScrollElement: () => viewportRef.current,
    estimateSize: () => estimateMessageSize,
    getItemKey: (index) => messages[index]?.id ?? index,
    overscan: 6,
    initialRect: { width: 800, height: 600 },
    enabled: isVirtualized,
  });

  const accessoryRuns = useMemo(() => {
    const result = new Map<number, string>();
    if (!renderTurnAccessory) return result;
    const seen = new Set<string>();
    for (let i = messages.length - 1; i >= 0; i--) {
      const runId = messages[i]?.runId;
      if (runId && !seen.has(runId)) {
        seen.add(runId);
        result.set(i, runId);
      }
    }
    return result;
  }, [messages, renderTurnAccessory]);

  const scrollToBottom = useCallback(() => {
    const element = viewportRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    previousTop.current = element.scrollTop;
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (!autoScroll) {
      followingRef.current = false;
    } else if (!scrolledUp) {
      followingRef.current = true;
    }
  }, [autoScroll, scrolledUp]);

  useIsomorphicLayoutEffect(() => {
    if (autoScroll && followingRef.current) scrollToBottom();
  });

  useIsomorphicLayoutEffect(() => {
    const content = contentRef.current;
    const viewport = viewportRef.current;
    if (!content || !viewport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (autoScroll && followingRef.current) scrollToBottom();
    });
    observer.observe(content);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [autoScroll, scrollToBottom]);

  const onScroll = () => {
    const element = viewportRef.current;
    if (!element) return;
    const top = element.scrollTop;
    const distance = distanceFromBottom(element);
    const movedUp = top < previousTop.current;
    previousTop.current = top;

    if (distance <= SCROLL_DETACH_THRESHOLD) {
      followingRef.current = autoScroll;
      if (scrolledUp) setScrolledUp(false);
    } else if (movedUp) {
      followingRef.current = false;
      if (!scrolledUp) setScrolledUp(true);
    }
  };

  const jumpToLatest = () => {
    followingRef.current = true;
    setScrolledUp(false);
    if (isVirtualized && messages.length > 0) {
      virtualizer.scrollToIndex(messages.length - 1, { align: "end" });
    }
    scrollToBottom();
    viewportRef.current?.focus({ preventScroll: true });
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (followingRef.current) scrollToBottom();
      });
    }
  };

  const renderRow = (message: AvrelMessage, index: number) => (
    <MessageRow
      message={message}
      accessoryRunId={accessoryRuns.get(index) ?? null}
      renderMessage={renderMessage}
      renderTurnAccessory={renderTurnAccessory}
      onCitationClick={onCitationClick}
      onRetryMessage={onRetryMessage}
    />
  );

  const effectiveConnectionStatus =
    connectionStatus === "closed" && !isStreaming ? "idle" : connectionStatus;
  const connectionMessage = connectionMessages[effectiveConnectionStatus];
  const state = scrolledUp
    ? "scrolled-up"
    : connectionStatus === "reconnecting"
      ? "reconnecting"
      : error
        ? "error"
        : loading
          ? "loading"
          : isStreaming
            ? "streaming"
            : messages.length === 0
              ? "empty"
              : "idle";

  return (
    <div
      {...rest}
      className={cn("avrel-message-thread", className)}
      data-avrel-component="message-thread"
      data-state={state}
      data-virtualized={isVirtualized ? "true" : "false"}
    >
      {connectionMessage ? (
        <div
          className="avrel-message-thread__connection"
          role="status"
          aria-live="polite"
          data-connection={effectiveConnectionStatus}
        >
          <span>{connectionMessage}</span>
          {onReconnect &&
          (effectiveConnectionStatus === "closed" ||
            effectiveConnectionStatus === "error" ||
            effectiveConnectionStatus === "degraded") ? (
            <Button size="sm" variant="ghost" onClick={onReconnect}>
              Reconnect
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="avrel-message-thread__body">
        {/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- the scrollable log must be keyboard reachable */}
        <div
          ref={setViewport}
          className="avrel-message-thread__viewport"
          role="log"
          aria-label={rest["aria-label"] ?? "Conversation"}
          aria-live="polite"
          aria-relevant="additions"
          aria-busy={loading || undefined}
          tabIndex={0}
          onScroll={onScroll}
        >
          <div ref={contentRef} className="avrel-message-thread__content">
            {loading && messages.length === 0 ? (
              <div className="avrel-message-thread__loading" role="status">
                <span className="avrel-visually-hidden">Loading messages…</span>
                <div className="avrel-skeleton" />
                <div className="avrel-skeleton" />
                <div className="avrel-skeleton" />
              </div>
            ) : messages.length === 0 && !error ? (
              <div className="avrel-message-thread__empty">
                {emptyState ?? "No messages yet. Send a message to start the conversation."}
              </div>
            ) : isVirtualized ? (
              <div
                className="avrel-message-thread__virtual"
                style={{ height: virtualizer.getTotalSize() }}
              >
                {virtualizer.getVirtualItems().map((item) => {
                  const message = messages[item.index];
                  if (!message) return null;
                  return (
                    <div
                      key={item.key}
                      ref={virtualizer.measureElement}
                      data-index={item.index}
                      className="avrel-message-thread__virtual-item"
                      style={{ transform: `translateY(${item.start}px)` }}
                      aria-posinset={item.index + 1}
                      aria-setsize={messages.length}
                    >
                      {renderRow(message, item.index)}
                    </div>
                  );
                })}
              </div>
            ) : (
              messages.map((message, index) => (
                <div key={message.id} className="avrel-message-thread__item">
                  {renderRow(message, index)}
                </div>
              ))
            )}
            {error ? (
              <div className="avrel-message-thread__error" role="alert">
                <span>{error}</span>
                {onRetry ? (
                  <Button size="sm" onClick={onRetry}>
                    Retry
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        {scrolledUp ? (
          <Button className="avrel-message-thread__jump" variant="primary" onClick={jumpToLatest}>
            <Icon name="down" />
            Jump to latest
          </Button>
        ) : null}
      </div>
    </div>
  );
});
