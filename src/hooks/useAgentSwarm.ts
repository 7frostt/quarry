"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  playBubblePop,
  playHealthChord,
  playIndexSnap,
  playStressPulse,
} from "@/lib/agentAudio";
import {
  AGENT_IDS,
  analyzeUserCanvasPrompt,
  buildFileDropHuddle,
  buildIdleMiniDialogue,
  buildLockAuditorReaction,
  buildManualFixReaction,
  buildMidStressSwarmLines,
  buildQueryPlanReaction,
  buildResetReaction,
  buildScaleReaction,
  buildSchemaLoadHuddle,
  buildStressDialogue,
  buildSwarmStepDialogue,
  buildSwarmWrapUp,
  buildWorkloadReaction,
  calculateSwarmEtaSeconds,
  computeAgentBounds,
  createInitialAgents,
  createInitialStressState,
  createInitialSwarmState,
  pickAmbientObservation,
  resolveTableAnchor,
  type AgentBeat,
  type AgentId,
  type AgentLogEntry,
  type AgentMood,
} from "@/lib/agentSwarm";
import { SwarmStore, type NodeAgentAction } from "@/lib/swarmStore";
import type {
  BottleneckIssue,
  IndexDef,
  QuerySimulationResult,
  SchemaModel,
  SimulationResult,
} from "@/types/schema";

export type { NodeAgentAction } from "@/lib/swarmStore";

interface UseAgentSwarmOptions {
  schema: SchemaModel;
  simulation: SimulationResult;
  initialPositions: Record<string, { x: number; y: number }>;
  appliedFixIds: Set<string>;
  customIndexes: IndexDef[];
  audioEnabled: boolean;
  onApplyIssueById: (issueId: string) => void;
  onApplyAllInstant: () => void;
  onRevertAll: () => void;
  onToggleColumnIndex: (tableName: string, columnName: string) => void;
  onOpenLockAuditor: () => void;
}

const MAX_COMMS_LOG = 48;
const STRESS_DURATION_MS = 10_000;
const STRESS_TICK_MS = 350;

function actionsEqual(
  a: Record<string, NodeAgentAction>,
  b: Record<string, NodeAgentAction>
): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

export function useAgentSwarm({
  schema,
  simulation,
  initialPositions,
  audioEnabled,
  onApplyIssueById,
  onApplyAllInstant,
  onRevertAll,
  onToggleColumnIndex,
  onOpenLockAuditor,
}: UseAgentSwarmOptions) {
  const [store] = useState(
    () => new SwarmStore(createInitialAgents(schema, initialPositions), initialPositions)
  );

  const positionsGetterRef = useRef<(() => Record<string, { x: number; y: number }>) | null>(
    null
  );
  const draggingTableRef = useRef<string | null>(null);
  const latestSchemaRef = useRef(schema);
  const latestSimRef = useRef(simulation);
  const latestAudioRef = useRef(audioEnabled);
  const latestPositionsRef = useRef(initialPositions);
  const logSeqRef = useRef(0);
  const msgSeqRef = useRef(0);

  // Shared non-repeating shuffle-bag IDs across all categories
  const usedDialogueIdsRef = useRef<Set<string>>(new Set());

  // Swarm execution refs
  const swarmQueueRef = useRef<BottleneckIssue[]>([]);
  const swarmIndexRef = useRef(0);
  const swarmPhaseRef = useRef<"scout" | "architect" | "apply">("scout");
  const swarmPausedRef = useRef(false);
  const swarmRunningRef = useRef(false);
  const midStressSwarmRef = useRef(false);
  const swarmBaselineRef = useRef({
    latencyMs: 0,
    health: 0,
    fixedCount: 0,
  });
  const swarmStepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swarmFollowupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swarmCountdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const replayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const ambientTickCountRef = useRef(0);

  // Stress execution refs
  const stressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stressFollowupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stressTickCountRef = useRef(0);
  const stressRemainingMsRef = useRef(0);
  const stressHadCriticalRef = useRef(false);

  // Reactive & ambient timers
  const ambientBubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactiveFollowupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactiveCooldownRef = useRef<number>(0);
  const scaleDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workloadDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const huddleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevScaleRef = useRef<number>(simulation.baseRowScale);
  const prevWorkloadRef = useRef<string>(simulation.workload);
  const skipNextScaleRef = useRef<boolean>(false);

  useEffect(() => {
    latestSchemaRef.current = schema;
    latestSimRef.current = simulation;
    latestAudioRef.current = audioEnabled;
    latestPositionsRef.current = initialPositions;
  });

  const syncAgentsVisibility = useCallback(() => {
    const enabled = store.getSlice("comms").agentsEnabled;
    const swarmActive = store.getSlice("swarm").swarmState.status !== "idle";
    const stressActive = store.getSlice("stress").active;
    const nextVisible = enabled || swarmActive || stressActive;

    store.updateSlice("agents", (prev) =>
      prev.visible === nextVisible ? prev : { ...prev, visible: nextVisible }
    );
  }, [store]);

  const registerPositionsGetter = useCallback(
    (getter: () => Record<string, { x: number; y: number }>) => {
      positionsGetterRef.current = getter;
    },
    []
  );

  const getPositions = useCallback((): Record<string, { x: number; y: number }> => {
    if (positionsGetterRef.current) {
      const live = positionsGetterRef.current();
      if (Object.keys(live).length > 0) return live;
    }
    return latestPositionsRef.current;
  }, []);

  const pushLog = useCallback(
    (agent: AgentId | "user", text: string, table: string | null) => {
      store.updateSlice("comms", (prev) => {
        if (prev.commsLog[0]?.agent === agent && prev.commsLog[0]?.text === text) {
          return prev;
        }
        logSeqRef.current += 1;
        const entry: AgentLogEntry = {
          id: `log-${logSeqRef.current}`,
          agent,
          text,
          table,
          timestamp: Date.now(),
        };
        return {
          ...prev,
          commsLog: [entry, ...prev.commsLog].slice(0, MAX_COMMS_LOG),
        };
      });
    },
    [store]
  );

  const updateActiveNodeActions = useCallback(
    (updater: (prev: Record<string, NodeAgentAction>) => Record<string, NodeAgentAction>) => {
      store.updateSlice("canvasSignals", (prev) => {
        const nextActions = updater(prev.activeNodeActions);
        if (actionsEqual(prev.activeNodeActions, nextActions)) {
          return prev;
        }
        return {
          ...prev,
          activeNodeActions: nextActions,
        };
      });
    },
    [store]
  );

  const scheduleTypingTimer = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      typingTimersRef.current.delete(id);
      fn();
    }, ms);
    typingTimersRef.current.add(id);
    return id;
  }, []);

  const clearTypingTimers = useCallback(() => {
    for (const id of typingTimersRef.current) {
      clearTimeout(id);
    }
    typingTimersRef.current.clear();
  }, []);

  const setAgentTyping = useCallback(
    (
      agent: AgentId,
      tableName: string | null,
      columnName: string | null,
      mood: AgentMood = "idle",
      stepOffset = 0
    ) => {
      const schemaNow = latestSchemaRef.current;
      const positions = getPositions();
      const tableDef = tableName
        ? schemaNow.tables.find((t) => t.name === tableName) ?? null
        : null;

      let nextX: number | undefined;
      let nextY: number | undefined;
      if (tableDef) {
        const nodePos = positions[tableDef.name] ?? { x: 120, y: 120 };
        const anchored = resolveTableAnchor(nodePos, tableDef, columnName, agent, stepOffset);
        if (draggingTableRef.current === tableDef.name) {
          nextX = anchored.worldX - 150;
          nextY = anchored.worldY - 70;
        } else {
          nextX = anchored.worldX;
          nextY = anchored.worldY;
        }
      }

      store.updateSlice("agents", (prev) => {
        const cur = prev.agents[agent];
        return {
          ...prev,
          bounds: computeAgentBounds(positions),
          agents: {
            ...prev.agents,
            [agent]: {
              ...cur,
              worldX: nextX ?? cur.worldX,
              worldY: nextY ?? cur.worldY,
              targetTable: tableName ?? cur.targetTable,
              targetColumn: columnName,
              message: null,
              isTyping: true,
              visible: true,
              mood,
            },
          },
        };
      });
    },
    [getPositions, store]
  );

  const moveAgent = useCallback(
    (
      agent: AgentId,
      tableName: string | null,
      columnName: string | null,
      message: string | null,
      mood: AgentMood = "idle",
      stepOffset = 0,
      explicitWorldPos?: { x: number; y: number }
    ) => {
      const schemaNow = latestSchemaRef.current;
      const positions = getPositions();
      const tableDef = tableName
        ? schemaNow.tables.find((t) => t.name === tableName) ?? null
        : null;

      let nextX: number | undefined;
      let nextY: number | undefined;

      if (explicitWorldPos) {
        nextX = explicitWorldPos.x;
        nextY = explicitWorldPos.y;
      } else if (tableDef) {
        const nodePos = positions[tableDef.name] ?? { x: 120, y: 120 };
        const anchored = resolveTableAnchor(nodePos, tableDef, columnName, agent, stepOffset);
        if (draggingTableRef.current === tableDef.name) {
          nextX = anchored.worldX - 150;
          nextY = anchored.worldY - 70;
        } else {
          nextX = anchored.worldX;
          nextY = anchored.worldY;
        }
      }

      if (message !== null) {
        msgSeqRef.current += 1;
      }
      const nextSeq = msgSeqRef.current;

      store.updateSlice("agents", (prev) => {
        const cur = prev.agents[agent];
        return {
          ...prev,
          bounds: computeAgentBounds(positions),
          agents: {
            ...prev.agents,
            [agent]: {
              ...cur,
              worldX: nextX ?? cur.worldX,
              worldY: nextY ?? cur.worldY,
              targetTable: tableName ?? cur.targetTable,
              targetColumn: columnName,
              message,
              messageSeq: message !== null ? nextSeq : cur.messageSeq,
              isTyping: false,
              visible: true,
              mood,
            },
          },
        };
      });
    },
    [getPositions, store]
  );

  const clearAgentBubbles = useCallback(
    (ids: AgentId[] = AGENT_IDS) => {
      store.updateSlice("agents", (prev) => {
        let changed = false;
        const nextAgents = { ...prev.agents };
        for (const id of ids) {
          if (
            nextAgents[id].message !== null ||
            nextAgents[id].isTyping ||
            nextAgents[id].mood !== "idle"
          ) {
            changed = true;
            nextAgents[id] = {
              ...nextAgents[id],
              message: null,
              isTyping: false,
              mood: "idle",
            };
          }
        }
        return changed ? { ...prev, agents: nextAgents } : prev;
      });
    },
    [store]
  );

  const speakStaggered = useCallback(
    (
      beat1: AgentBeat,
      beat2?: AgentBeat,
      delayMs = 880,
      options?: { bypassCooldown?: boolean; allowDuringSwarm?: boolean; beat3?: AgentBeat }
    ) => {
      if (swarmRunningRef.current && !options?.allowDuringSwarm) return;
      const now = Date.now();
      if (!options?.bypassCooldown && now - reactiveCooldownRef.current < 1050) {
        return;
      }
      reactiveCooldownRef.current = now;

      if (reactiveFollowupTimerRef.current) {
        clearTimeout(reactiveFollowupTimerRef.current);
        reactiveFollowupTimerRef.current = null;
      }

      moveAgent(beat1.agent, beat1.table, beat1.column, beat1.text, beat1.mood, 0);
      pushLog(beat1.agent, beat1.text, beat1.table);
      playBubblePop(latestAudioRef.current);

      const agentsToClear: AgentId[] = [beat1.agent];
      const typingLeadMs = 350;

      if (beat2) {
        agentsToClear.push(beat2.agent);
        const typeStart2 = Math.max(80, delayMs - typingLeadMs);
        scheduleTypingTimer(() => {
          if (swarmRunningRef.current && !options?.allowDuringSwarm) return;
          setAgentTyping(beat2.agent, beat2.table, beat2.column, beat2.mood, 1);
        }, typeStart2);

        reactiveFollowupTimerRef.current = setTimeout(() => {
          if (swarmRunningRef.current && !options?.allowDuringSwarm) return;
          moveAgent(beat2.agent, beat2.table, beat2.column, beat2.text, beat2.mood, 1);
          pushLog(beat2.agent, beat2.text, beat2.table);
          playBubblePop(latestAudioRef.current);
        }, delayMs);
      }

      const beat3 = options?.beat3;
      const totalDuration = beat3 ? delayMs * 2 : beat2 ? delayMs : 0;
      if (beat3 && beat2) {
        agentsToClear.push(beat3.agent);
        const beat3At = delayMs * 2;
        const typeStart3 = Math.max(delayMs + 80, beat3At - typingLeadMs);
        scheduleTypingTimer(() => {
          if (swarmRunningRef.current && !options?.allowDuringSwarm) return;
          setAgentTyping(beat3.agent, beat3.table, beat3.column, beat3.mood, 2);
        }, typeStart3);
        scheduleTypingTimer(() => {
          if (swarmRunningRef.current && !options?.allowDuringSwarm) return;
          moveAgent(beat3.agent, beat3.table, beat3.column, beat3.text, beat3.mood, 2);
          pushLog(beat3.agent, beat3.text, beat3.table);
          playBubblePop(latestAudioRef.current);
        }, beat3At);
      }

      if (ambientBubbleTimerRef.current) clearTimeout(ambientBubbleTimerRef.current);
      ambientBubbleTimerRef.current = setTimeout(() => {
        if (!swarmRunningRef.current) {
          clearAgentBubbles(agentsToClear);
        }
      }, totalDuration + 3200);
    },
    [moveAgent, setAgentTyping, scheduleTypingTimer, pushLog, clearAgentBubbles]
  );

  const clearReactiveTimers = useCallback(() => {
    clearTypingTimers();
    if (reactiveFollowupTimerRef.current) {
      clearTimeout(reactiveFollowupTimerRef.current);
      reactiveFollowupTimerRef.current = null;
    }
    if (scaleDebounceRef.current) {
      clearTimeout(scaleDebounceRef.current);
      scaleDebounceRef.current = null;
    }
    if (workloadDebounceRef.current) {
      clearTimeout(workloadDebounceRef.current);
      workloadDebounceRef.current = null;
    }
    if (huddleTimerRef.current) {
      clearTimeout(huddleTimerRef.current);
      huddleTimerRef.current = null;
    }
  }, [clearTypingTimers]);

  const clearSwarmTimers = useCallback(() => {
    clearTypingTimers();
    if (swarmStepTimerRef.current) {
      clearTimeout(swarmStepTimerRef.current);
      swarmStepTimerRef.current = null;
    }
    if (swarmFollowupTimerRef.current) {
      clearTimeout(swarmFollowupTimerRef.current);
      swarmFollowupTimerRef.current = null;
    }
    if (swarmCountdownRef.current) {
      clearInterval(swarmCountdownRef.current);
      swarmCountdownRef.current = null;
    }
    if (replayTimerRef.current) {
      clearTimeout(replayTimerRef.current);
      replayTimerRef.current = null;
    }
  }, [clearTypingTimers]);

  const clearStressTimers = useCallback(() => {
    clearTypingTimers();
    if (stressIntervalRef.current) {
      clearInterval(stressIntervalRef.current);
      stressIntervalRef.current = null;
    }
    if (stressFollowupTimerRef.current) {
      clearTimeout(stressFollowupTimerRef.current);
      stressFollowupTimerRef.current = null;
    }
  }, [clearTypingTimers]);

  const stopStressTest = useCallback(() => {
    clearStressTimers();
    midStressSwarmRef.current = false;
    store.setSlice("stress", createInitialStressState());
    store.updateSlice("canvasSignals", (prev) => {
      const nextActions: Record<string, NodeAgentAction> = {};
      for (const [k, v] of Object.entries(prev.activeNodeActions)) {
        if (v !== "stressed") nextActions[k] = v;
      }
      return {
        activeNodeActions: nextActions,
        isStressTesting: false,
      };
    });
    syncAgentsVisibility();
    clearAgentBubbles(["chaos"]);
  }, [clearStressTimers, store, syncAgentsVisibility, clearAgentBubbles]);

  const finishSwarmRun = useCallback(
    (applyRemaining: boolean) => {
      clearSwarmTimers();
      swarmRunningRef.current = false;
      swarmPausedRef.current = false;

      if (applyRemaining) {
        onApplyAllInstant();
      }

      const baseline = swarmBaselineRef.current;
      const afterLatency = applyRemaining
        ? Math.max(
            4,
            Math.round(
              latestSchemaRef.current.tables.reduce((acc, t) => {
                const m = latestSimRef.current.tableMetrics[t.name];
                return acc + Math.min(m?.estimatedLatencyMs ?? 4, 8.5);
              }, 0) * 10
            ) / 10
          )
        : latestSimRef.current.totalLatencyMs;
      const afterHealth = applyRemaining
        ? Math.max(latestSimRef.current.healthScore, 94)
        : latestSimRef.current.healthScore;

      const reductionPct =
        baseline.latencyMs > 0
          ? Math.max(
              0,
              Math.round(((baseline.latencyMs - afterLatency) / baseline.latencyMs) * 1000) /
                10
            )
          : 0;

      updateActiveNodeActions((prev) => {
        const next: Record<string, NodeAgentAction> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v === "stressed") next[k] = v;
        }
        return next;
      });
      store.setSlice("swarm", {
        swarmState: createInitialSwarmState(),
        swarmSummary: {
          beforeLatencyMs: baseline.latencyMs,
          afterLatencyMs: afterLatency,
          reductionPct,
          beforeHealth: baseline.health,
          afterHealth,
          fixedCount: baseline.fixedCount,
        },
      });
      syncAgentsVisibility();

      const lastTable = latestSchemaRef.current.tables[0]?.name ?? null;
      const wrapUp = buildSwarmWrapUp(
        afterHealth,
        afterLatency,
        latestSimRef.current.writeTaxPct,
        baseline.fixedCount,
        usedDialogueIdsRef.current
      );
      moveAgent("architect", lastTable, null, wrapUp.architectLine, "celebrating");
      pushLog("architect", wrapUp.architectLine, lastTable);

      if (swarmFollowupTimerRef.current) clearTimeout(swarmFollowupTimerRef.current);
      scheduleTypingTimer(() => {
        if (swarmRunningRef.current) return;
        setAgentTyping(wrapUp.followupAgent, lastTable, null, "celebrating", 1);
      }, 470);
      swarmFollowupTimerRef.current = setTimeout(() => {
        if (swarmRunningRef.current) return;
        moveAgent(
          wrapUp.followupAgent,
          lastTable,
          null,
          wrapUp.followupLine,
          "celebrating",
          1
        );
        pushLog(wrapUp.followupAgent, wrapUp.followupLine, lastTable);
        playBubblePop(latestAudioRef.current);
      }, 820);

      if (afterHealth >= 90) {
        playHealthChord(latestAudioRef.current);
      }

      if (ambientBubbleTimerRef.current) clearTimeout(ambientBubbleTimerRef.current);
      ambientBubbleTimerRef.current = setTimeout(() => {
        if (!swarmRunningRef.current) {
          clearAgentBubbles(["scout", "architect", "chaos"]);
        }
      }, 4200);
    },
    [
      clearSwarmTimers,
      onApplyAllInstant,
      updateActiveNodeActions,
      store,
      syncAgentsVisibility,
      moveAgent,
      setAgentTyping,
      scheduleTypingTimer,
      pushLog,
      clearAgentBubbles,
    ]
  );

  const runNextSwarmPhaseRef = useRef<() => void>(() => {});

  const schedulePhase = useCallback((ms: number) => {
    if (swarmStepTimerRef.current) clearTimeout(swarmStepTimerRef.current);
    swarmStepTimerRef.current = setTimeout(() => {
      if (!swarmRunningRef.current || swarmPausedRef.current) return;
      runNextSwarmPhaseRef.current();
    }, ms);
  }, []);

  useEffect(() => {
    runNextSwarmPhaseRef.current = () => {
      if (!swarmRunningRef.current || swarmPausedRef.current) return;

      const queue = swarmQueueRef.current;
      const idx = swarmIndexRef.current;
      if (idx >= queue.length) {
        finishSwarmRun(false);
        return;
      }

      const issue = queue[idx];
      const nextIssue = idx + 1 < queue.length ? queue[idx + 1] : null;
      const schemaNow = latestSchemaRef.current;
      const simNow = latestSimRef.current;
      const totalEtaMs =
        calculateSwarmEtaSeconds(queue.length, simNow.totalEstimatedRows) * 1000;
      const perStepMs = Math.max(520, Math.round(totalEtaMs / queue.length));
      const dialogue = buildSwarmStepDialogue(
        issue,
        nextIssue,
        schemaNow,
        simNow,
        idx,
        usedDialogueIdsRef.current
      );

      if (swarmPhaseRef.current === "scout") {
        store.updateSlice("swarm", (prev) => ({
          ...prev,
          swarmState: {
            ...prev.swarmState,
            status: "running",
            completedSteps: idx,
            currentIssueId: issue.id,
            currentTable: issue.table,
            currentLabel: `${issue.table}.${issue.columns[0] ?? "pk"}`,
          },
        }));
        updateActiveNodeActions((prev) => ({
          ...prev,
          [issue.table]: "scanning",
        }));
        moveAgent(
          "scout",
          issue.table,
          issue.columns[0] ?? null,
          dialogue.scoutLine,
          "scanning",
          idx
        );
        pushLog("scout", dialogue.scoutLine, issue.table);
        playBubblePop(latestAudioRef.current);

        swarmPhaseRef.current = "architect";
        schedulePhase(Math.round(perStepMs * 0.36));
        return;
      }

      if (swarmPhaseRef.current === "architect") {
        updateActiveNodeActions((prev) => ({
          ...prev,
          [issue.table]: "fixing",
        }));
        moveAgent(
          "architect",
          issue.table,
          issue.columns[0] ?? null,
          dialogue.architectStartLine,
          "fixing",
          idx
        );
        pushLog("architect", dialogue.architectStartLine, issue.table);

        swarmPhaseRef.current = "apply";
        schedulePhase(Math.round(perStepMs * 0.44));
        return;
      }

      onApplyIssueById(issue.id);
      playIndexSnap(latestAudioRef.current);
      moveAgent(
        "architect",
        issue.table,
        issue.columns[0] ?? null,
        dialogue.architectDoneLine,
        "celebrating",
        idx
      );
      pushLog("architect", dialogue.architectDoneLine, issue.table);

      if (dialogue.chaosLine) {
        const chaosTable =
          schemaNow.tables[(idx + 1) % Math.max(1, schemaNow.tables.length)]?.name ??
          issue.table;
        if (swarmFollowupTimerRef.current) clearTimeout(swarmFollowupTimerRef.current);
        scheduleTypingTimer(() => {
          if (!swarmRunningRef.current || swarmPausedRef.current) return;
          setAgentTyping("chaos", chaosTable, null, "warning", idx);
        }, 410);
        swarmFollowupTimerRef.current = setTimeout(() => {
          if (!swarmRunningRef.current || swarmPausedRef.current) return;
          moveAgent("chaos", chaosTable, null, dialogue.chaosLine, "warning", idx);
          pushLog("chaos", dialogue.chaosLine!, chaosTable);

          if (dialogue.architectChaosReply) {
            const replyText = dialogue.architectChaosReply;
            scheduleTypingTimer(() => {
              if (!swarmRunningRef.current || swarmPausedRef.current) return;
              setAgentTyping("architect", issue.table, issue.columns[0] ?? null, "celebrating", idx + 1);
            }, 430);
            swarmFollowupTimerRef.current = setTimeout(() => {
              if (!swarmRunningRef.current || swarmPausedRef.current) return;
              moveAgent(
                "architect",
                issue.table,
                issue.columns[0] ?? null,
                replyText,
                "celebrating",
                idx + 1
              );
              pushLog("architect", replyText, issue.table);
            }, 780);
          }
        }, 760);
      } else if (dialogue.scoutReactLine) {
        if (swarmFollowupTimerRef.current) clearTimeout(swarmFollowupTimerRef.current);
        scheduleTypingTimer(() => {
          if (!swarmRunningRef.current || swarmPausedRef.current) return;
          setAgentTyping(
            "scout",
            nextIssue?.table ?? issue.table,
            nextIssue?.columns[0] ?? null,
            "scanning",
            idx + 1
          );
        }, 390);
        swarmFollowupTimerRef.current = setTimeout(() => {
          if (!swarmRunningRef.current || swarmPausedRef.current) return;
          moveAgent(
            "scout",
            nextIssue?.table ?? issue.table,
            nextIssue?.columns[0] ?? null,
            dialogue.scoutReactLine,
            "scanning",
            idx + 1
          );
          pushLog("scout", dialogue.scoutReactLine!, nextIssue?.table ?? issue.table);
        }, 740);
      }

      updateActiveNodeActions((prev) => {
        const next = { ...prev };
        if (next[issue.table] !== "stressed") {
          delete next[issue.table];
        }
        return next;
      });

      swarmIndexRef.current = idx + 1;
      swarmPhaseRef.current = "scout";

      store.updateSlice("swarm", (prev) => ({
        ...prev,
        swarmState: {
          ...prev.swarmState,
          completedSteps: idx + 1,
        },
      }));

      schedulePhase(Math.round(perStepMs * 0.22));
    };
  }, [
    finishSwarmRun,
    store,
    updateActiveNodeActions,
    moveAgent,
    setAgentTyping,
    scheduleTypingTimer,
    pushLog,
    onApplyIssueById,
    schedulePhase,
  ]);

  const startCountdownTimer = useCallback(() => {
    if (swarmCountdownRef.current) clearInterval(swarmCountdownRef.current);
    swarmCountdownRef.current = setInterval(() => {
      if (!swarmRunningRef.current || swarmPausedRef.current) return;
      store.updateSlice("swarm", (prev) => {
        const nextRemaining = Math.max(
          0.1,
          Math.round((prev.swarmState.remainingSec - 0.1) * 10) / 10
        );
        return {
          ...prev,
          swarmState: {
            ...prev.swarmState,
            remainingSec: nextRemaining,
          },
        };
      });
    }, 100);
  }, [store]);

  const startSwarmFix = useCallback(() => {
    const simNow = latestSimRef.current;
    const unfixed = simNow.issues
      .filter((i) => !i.isApplied)
      .sort((a, b) => {
        const sevRank = (s: BottleneckIssue["severity"]) =>
          s === "critical" ? 0 : s === "high" ? 1 : 2;
        if (sevRank(a.severity) !== sevRank(b.severity)) {
          return sevRank(a.severity) - sevRank(b.severity);
        }
        return b.beforeMs - a.beforeMs;
      });

    if (unfixed.length === 0) return;

    clearSwarmTimers();
    const etaSec = calculateSwarmEtaSeconds(unfixed.length, simNow.totalEstimatedRows);

    swarmQueueRef.current = unfixed;
    swarmIndexRef.current = 0;
    swarmPhaseRef.current = "scout";
    swarmPausedRef.current = false;
    swarmRunningRef.current = true;
    swarmBaselineRef.current = {
      latencyMs: simNow.totalLatencyMs,
      health: simNow.healthScore,
      fixedCount: unfixed.length,
    };

    store.setSlice("swarm", {
      swarmState: {
        status: "running",
        totalSteps: unfixed.length,
        completedSteps: 0,
        currentIssueId: unfixed[0].id,
        currentTable: unfixed[0].table,
        currentLabel: `${unfixed[0].table}.${unfixed[0].columns[0] ?? "pk"}`,
        estimatedTotalSec: etaSec,
        remainingSec: etaSec,
        baselineLatencyMs: simNow.totalLatencyMs,
        baselineHealthScore: simNow.healthScore,
      },
      swarmSummary: null,
    });
    syncAgentsVisibility();

    // 3-agent mid-stress exchange when launching Swarm Fix during active Stress Test!
    if (store.getSlice("stress").active) {
      midStressSwarmRef.current = true;
      const mid = buildMidStressSwarmLines("start");
      const targetTable = unfixed[0].table;
      if (mid.beat1 && mid.beat2) {
        speakStaggered(
          { ...mid.beat1, table: targetTable },
          { ...mid.beat2, table: targetTable },
          820,
          { bypassCooldown: true, allowDuringSwarm: true }
        );
      }
      startCountdownTimer();
      schedulePhase(1680);
      return;
    }

    startCountdownTimer();
    runNextSwarmPhaseRef.current();
  }, [clearSwarmTimers, store, syncAgentsVisibility, speakStaggered, startCountdownTimer, schedulePhase]);

  const togglePauseSwarm = useCallback(() => {
    if (!swarmRunningRef.current) return;
    const nextPaused = !swarmPausedRef.current;
    swarmPausedRef.current = nextPaused;

    store.updateSlice("swarm", (prev) => ({
      ...prev,
      swarmState: {
        ...prev.swarmState,
        status: nextPaused ? "paused" : "running",
      },
    }));

    if (nextPaused) {
      if (swarmStepTimerRef.current) {
        clearTimeout(swarmStepTimerRef.current);
        swarmStepTimerRef.current = null;
      }
    } else {
      runNextSwarmPhaseRef.current();
    }
  }, [store]);

  const cancelSwarm = useCallback(() => {
    clearSwarmTimers();
    swarmRunningRef.current = false;
    swarmPausedRef.current = false;
    midStressSwarmRef.current = false;
    store.updateSlice("swarm", (prev) => ({
      ...prev,
      swarmState: createInitialSwarmState(),
    }));
    updateActiveNodeActions((prev) => {
      const next: Record<string, NodeAgentAction> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (v === "stressed") next[k] = v;
      }
      return next;
    });
    syncAgentsVisibility();
    clearAgentBubbles(["scout", "architect"]);
  }, [clearSwarmTimers, store, updateActiveNodeActions, syncAgentsVisibility, clearAgentBubbles]);

  const dismissSwarmSummary = useCallback(() => {
    store.updateSlice("swarm", (prev) => ({
      ...prev,
      swarmSummary: null,
    }));
  }, [store]);

  const revertAndReplaySwarm = useCallback(() => {
    clearSwarmTimers();
    store.updateSlice("swarm", (prev) => ({
      ...prev,
      swarmSummary: null,
    }));
    onRevertAll();
    replayTimerRef.current = setTimeout(() => {
      startSwarmFix();
    }, 180);
  }, [clearSwarmTimers, store, onRevertAll, startSwarmFix]);

  const startStressTest = useCallback(() => {
    clearStressTimers();
    stressTickCountRef.current = 0;
    stressRemainingMsRef.current = STRESS_DURATION_MS;
    const simNow = latestSimRef.current;
    stressHadCriticalRef.current = simNow.issues.some(
      (i) => !i.isApplied && i.severity === "critical"
    );

    const baseQps = Math.round(
      Math.max(420, Math.min(18500, Math.log10(simNow.baseRowScale + 10) * 1450)) *
        (simNow.workload === "read-heavy" ? 1.35 : simNow.workload === "write-heavy" ? 0.85 : 1)
    );
    const initialP99 = Math.round(Math.max(6, simNow.totalLatencyMs * 0.96));

    store.setSlice("stress", {
      active: true,
      remainingSec: Math.ceil(STRESS_DURATION_MS / 1000),
      qps: baseQps,
      p99Ms: initialP99,
      samples: [initialP99],
    });
    store.updateSlice("canvasSignals", (prev) => ({
      ...prev,
      isStressTesting: true,
    }));
    syncAgentsVisibility();
    playStressPulse(latestAudioRef.current);

    stressIntervalRef.current = setInterval(() => {
      stressRemainingMsRef.current -= STRESS_TICK_MS;
      stressTickCountRef.current += 1;
      const tick = stressTickCountRef.current;

      if (stressRemainingMsRef.current <= 0) {
        stopStressTest();
        return;
      }

      const currentSim = latestSimRef.current;
      const currentSchema = latestSchemaRef.current;
      const wave = 1 + Math.sin(tick * 0.85) * 0.08 + Math.cos(tick * 0.37) * 0.04;
      const scaleFactor =
        currentSim.workload === "read-heavy"
          ? 1.35
          : currentSim.workload === "write-heavy"
            ? 0.85
            : 1;
      const qps = Math.round(
        Math.max(380, Math.log10(currentSim.baseRowScale + 10) * 1450 * scaleFactor * wave)
      );
      const p99Ms = Math.max(
        4,
        Math.round(currentSim.totalLatencyMs * (0.94 + Math.sin(tick * 1.1) * 0.06))
      );

      const nextActions: Record<string, NodeAgentAction> = {};
      for (const table of currentSchema.tables) {
        const m = currentSim.tableMetrics[table.name];
        if (m && m.status === "critical") {
          nextActions[table.name] = "stressed";
        }
      }
      updateActiveNodeActions((prev) => {
        const merged: Record<string, NodeAgentAction> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v === "scanning" || v === "fixing") merged[k] = v;
        }
        for (const [k, v] of Object.entries(nextActions)) {
          if (!merged[k]) merged[k] = v;
        }
        return merged;
      });

      store.updateSlice("stress", (prev) => ({
        active: true,
        remainingSec: Math.max(1, Math.ceil(stressRemainingMsRef.current / 1000)),
        qps,
        p99Ms,
        samples: [...prev.samples, p99Ms].slice(-30),
      }));

      const hasCriticalNow = currentSim.issues.some(
        (i) => !i.isApplied && i.severity === "critical"
      );
      const clearedMidBurst = stressHadCriticalRef.current && !hasCriticalNow && p99Ms < 65;

      // Special 3rd beat if Swarm Fix cleared P99 mid-stress!
      if (clearedMidBurst && midStressSwarmRef.current) {
        midStressSwarmRef.current = false;
        stressHadCriticalRef.current = false;
        const midCleared = buildMidStressSwarmLines("cleared");
        if (midCleared.beat1) {
          const t0 = currentSchema.tables[0]?.name ?? null;
          moveAgent("chaos", t0, null, midCleared.beat1.text, "celebrating", tick);
          pushLog("chaos", midCleared.beat1.text, t0);
        }
        return;
      }

      if ((tick % 5 === 1 || clearedMidBurst) && !swarmRunningRef.current) {
        const exchange = buildStressDialogue(
          currentSchema,
          currentSim,
          qps,
          p99Ms,
          tick,
          stressHadCriticalRef.current,
          usedDialogueIdsRef.current
        );
        moveAgent(
          exchange.speaker,
          exchange.table,
          exchange.column,
          exchange.text,
          hasCriticalNow ? "warning" : "celebrating",
          tick
        );
        pushLog(exchange.speaker, exchange.text, exchange.table);

        if (exchange.followup) {
          const fu = exchange.followup;
          if (stressFollowupTimerRef.current) clearTimeout(stressFollowupTimerRef.current);
          scheduleTypingTimer(() => {
            if (!store.getSlice("stress").active || swarmRunningRef.current) return;
            setAgentTyping(
              fu.speaker,
              exchange.table,
              exchange.column,
              hasCriticalNow ? "scanning" : "celebrating",
              tick + 1
            );
          }, 530);
          stressFollowupTimerRef.current = setTimeout(() => {
            if (!store.getSlice("stress").active || swarmRunningRef.current) return;
            moveAgent(
              fu.speaker,
              exchange.table,
              exchange.column,
              fu.text,
              hasCriticalNow ? "scanning" : "celebrating",
              tick + 1
            );
            pushLog(fu.speaker, fu.text, exchange.table);
          }, 880);
        }

        if (clearedMidBurst) {
          stressHadCriticalRef.current = false;
        }
      }
    }, STRESS_TICK_MS);
  }, [
    clearStressTimers,
    store,
    syncAgentsVisibility,
    stopStressTest,
    updateActiveNodeActions,
    moveAgent,
    setAgentTyping,
    scheduleTypingTimer,
    pushLog,
  ]);

  const toggleStressTest = useCallback(() => {
    if (store.getSlice("stress").active) {
      stopStressTest();
    } else {
      startStressTest();
    }
  }, [store, stopStressTest, startStressTest]);

  // ---------- REACTIVE USER ACTION TRIGGERS ----------

  // Debounced Row Scale Slider reaction (340ms)
  useEffect(() => {
    if (prevScaleRef.current === simulation.baseRowScale) return;
    prevScaleRef.current = simulation.baseRowScale;

    if (skipNextScaleRef.current) {
      skipNextScaleRef.current = false;
      return;
    }

    if (scaleDebounceRef.current) clearTimeout(scaleDebounceRef.current);
    scaleDebounceRef.current = setTimeout(() => {
      if (swarmRunningRef.current || store.getSlice("stress").active) return;
      const reaction = buildScaleReaction(
        latestSimRef.current.baseRowScale,
        latestSchemaRef.current,
        latestSimRef.current,
        usedDialogueIdsRef.current
      );
      if (reaction) {
        speakStaggered(reaction.beat1, reaction.beat2, 880);
      }
    }, 340);

    return () => {
      if (scaleDebounceRef.current) clearTimeout(scaleDebounceRef.current);
    };
  }, [simulation.baseRowScale, store, speakStaggered]);

  // Debounced Workload switch reaction (280ms)
  useEffect(() => {
    if (prevWorkloadRef.current === simulation.workload) return;
    prevWorkloadRef.current = simulation.workload;

    if (workloadDebounceRef.current) clearTimeout(workloadDebounceRef.current);
    workloadDebounceRef.current = setTimeout(() => {
      if (swarmRunningRef.current) return;
      const reaction = buildWorkloadReaction(
        latestSimRef.current.workload,
        latestSchemaRef.current,
        latestSimRef.current,
        usedDialogueIdsRef.current
      );
      speakStaggered(reaction.beat1);
    }, 280);

    return () => {
      if (workloadDebounceRef.current) clearTimeout(workloadDebounceRef.current);
    };
  }, [simulation.workload, speakStaggered]);

  const reactToManualFix = useCallback(
    (tableName: string, columnName: string, savedMs: number) => {
      if (swarmRunningRef.current) return;
      const beat = buildManualFixReaction(
        tableName,
        columnName,
        savedMs,
        usedDialogueIdsRef.current
      );
      speakStaggered(beat, undefined, 0, { bypassCooldown: true });
    },
    [speakStaggered]
  );

  const reactToReset = useCallback(() => {
    store.updateSlice("swarm", (prev) =>
      prev.swarmSummary === null ? prev : { ...prev, swarmSummary: null }
    );
    if (swarmRunningRef.current) return;
    const simNow = latestSimRef.current;
    const firstTable = latestSchemaRef.current.tables[0]?.name ?? null;
    const beat = buildResetReaction(
      simNow.baselineHealthScore,
      firstTable,
      usedDialogueIdsRef.current
    );
    speakStaggered(beat, undefined, 0, { bypassCooldown: true });
  }, [store, speakStaggered]);

  const reactToQueryPlan = useCallback(
    (result: QuerySimulationResult) => {
      if (swarmRunningRef.current) return;
      const reaction = buildQueryPlanReaction(result, usedDialogueIdsRef.current);
      speakStaggered(reaction.beat1, reaction.beat2, 880, { bypassCooldown: true });
    },
    [speakStaggered]
  );

  const reactToLockAuditorOpen = useCallback(() => {
    if (swarmRunningRef.current) return;
    const reaction = buildLockAuditorReaction(
      latestSchemaRef.current,
      usedDialogueIdsRef.current
    );
    speakStaggered(reaction.beat1, reaction.beat2, 920, { bypassCooldown: true });
  }, [speakStaggered]);

  // Ambient idle patrol loop: alternates solo observation & 2-agent mini-dialogues
  useEffect(() => {
    const interval = setInterval(() => {
      if (swarmRunningRef.current) return;
      if (!store.getSlice("comms").agentsEnabled) return;
      if (store.getSlice("swarm").swarmState.status !== "idle") return;
      if (store.getSlice("stress").active) return;

      ambientTickCountRef.current += 1;
      const runMiniDialogue = ambientTickCountRef.current % 2 === 0;

      if (runMiniDialogue) {
        const pair = buildIdleMiniDialogue(
          latestSchemaRef.current,
          latestSimRef.current,
          usedDialogueIdsRef.current
        );
        if (pair) {
          speakStaggered(pair.beat1, pair.beat2, 960, { bypassCooldown: true });
          return;
        }
      }

      const obs = pickAmbientObservation(
        latestSchemaRef.current,
        latestSimRef.current,
        usedDialogueIdsRef.current
      );
      if (!obs) return;

      moveAgent(
        obs.agent,
        obs.table,
        obs.column,
        obs.text,
        obs.agent === "chaos" ? "warning" : "scanning",
        usedDialogueIdsRef.current.size
      );
      pushLog(obs.agent, obs.text, obs.table);
      playBubblePop(latestAudioRef.current);

      if (ambientBubbleTimerRef.current) clearTimeout(ambientBubbleTimerRef.current);
      ambientBubbleTimerRef.current = setTimeout(() => {
        if (!swarmRunningRef.current) {
          clearAgentBubbles([obs.agent]);
        }
      }, 3400);
    }, 6400);

    return () => {
      clearInterval(interval);
    };
  }, [store, moveAgent, pushLog, clearAgentBubbles, speakStaggered]);

  const handleNodeDragStart = useCallback(
    (tableName: string) => {
      draggingTableRef.current = tableName;
      store.updateSlice("agents", (prev) => {
        let changed = false;
        const nextAgents = { ...prev.agents };
        for (const id of AGENT_IDS) {
          if (nextAgents[id].targetTable === tableName) {
            changed = true;
            nextAgents[id] = {
              ...nextAgents[id],
              worldX: nextAgents[id].worldX - 150,
              worldY: nextAgents[id].worldY - 60,
            };
          }
        }
        return changed ? { ...prev, agents: nextAgents } : prev;
      });
    },
    [store]
  );

  const handleNodeDragStop = useCallback(() => {
    draggingTableRef.current = null;
  }, []);

  const handleUserCanvasChat = useCallback(
    (
      prompt: string,
      hoveredTable: string | null,
      worldPos: { x: number; y: number }
    ) => {
      const schemaNow = latestSchemaRef.current;
      const simNow = latestSimRef.current;
      pushLog("user", prompt, hoveredTable);

      const decision = analyzeUserCanvasPrompt(prompt, hoveredTable, schemaNow, simNow);
      const replyTargetPos = decision.targetTable
        ? undefined
        : { x: worldPos.x + 28, y: worldPos.y - 24 };

      moveAgent(
        decision.agent,
        decision.targetTable,
        null,
        decision.reply,
        decision.action === "fix_table" ? "fixing" : "scanning",
        0,
        replyTargetPos
      );
      pushLog(decision.agent, decision.reply, decision.targetTable);
      playBubblePop(latestAudioRef.current);

      if (decision.action === "fix_table" && decision.targetTable) {
        const unfixedForTable = simNow.issues.filter(
          (i) => !i.isApplied && i.table === decision.targetTable
        );
        if (unfixedForTable.length > 0) {
          for (const iss of unfixedForTable) {
            onApplyIssueById(iss.id);
          }
          playIndexSnap(latestAudioRef.current);
        } else {
          const tDef = schemaNow.tables.find((t) => t.name === decision.targetTable);
          const candidateCol =
            tDef?.columns.find((c) => c.isForeignKey && !c.isIndexed) ??
            tDef?.columns.find((c) => !c.isPrimaryKey);
          if (tDef && candidateCol) {
            onToggleColumnIndex(tDef.name, candidateCol.name);
            playIndexSnap(latestAudioRef.current);
          }
        }
      } else if (decision.action === "start_swarm") {
        startSwarmFix();
      } else if (decision.action === "start_stress") {
        startStressTest();
      } else if (decision.action === "open_lock_auditor") {
        onOpenLockAuditor();
      }

      if (ambientBubbleTimerRef.current) clearTimeout(ambientBubbleTimerRef.current);
      ambientBubbleTimerRef.current = setTimeout(() => {
        if (!swarmRunningRef.current) {
          clearAgentBubbles([decision.agent]);
        }
      }, 4200);
    },
    [
      pushLog,
      moveAgent,
      onApplyIssueById,
      onToggleColumnIndex,
      startSwarmFix,
      startStressTest,
      onOpenLockAuditor,
      clearAgentBubbles,
    ]
  );

  const resetSwarmForSchema = useCallback(
    (
      nextSchema: SchemaModel,
      nextPositions: Record<string, { x: number; y: number }>,
      sourceLabel?: string,
      options?: { isFileUpload?: boolean }
    ) => {
      clearSwarmTimers();
      clearStressTimers();
      clearReactiveTimers();
      if (ambientBubbleTimerRef.current) clearTimeout(ambientBubbleTimerRef.current);
      swarmRunningRef.current = false;
      swarmPausedRef.current = false;
      midStressSwarmRef.current = false;
      skipNextScaleRef.current = true;
      store.setSlice("swarm", {
        swarmState: createInitialSwarmState(),
        swarmSummary: null,
      });
      store.setSlice("stress", createInitialStressState());
      store.setSlice("canvasSignals", {
        activeNodeActions: {},
        isStressTesting: false,
      });
      usedDialogueIdsRef.current.clear();
      store.updateSlice("agents", (prev) => ({
        ...prev,
        bounds: computeAgentBounds(nextPositions),
        agents: createInitialAgents(nextSchema, nextPositions),
      }));
      syncAgentsVisibility();

      // Trigger 3-beat file drop huddle OR 2-beat preset/schema huddle
      huddleTimerRef.current = setTimeout(() => {
        if (options?.isFileUpload && sourceLabel) {
          const fileHuddle = buildFileDropHuddle(
            sourceLabel,
            latestSchemaRef.current,
            latestSimRef.current,
            usedDialogueIdsRef.current
          );
          speakStaggered(fileHuddle.beat1, fileHuddle.beat2, 920, {
            bypassCooldown: true,
            beat3: fileHuddle.beat3,
          });
          return;
        }
        const huddle = buildSchemaLoadHuddle(
          latestSchemaRef.current,
          latestSimRef.current,
          sourceLabel,
          usedDialogueIdsRef.current
        );
        speakStaggered(huddle.beat1, huddle.beat2, 920, { bypassCooldown: true });
      }, 380);
    },
    [clearSwarmTimers, clearStressTimers, clearReactiveTimers, store, syncAgentsVisibility, speakStaggered]
  );

  useEffect(() => {
    return () => {
      clearSwarmTimers();
      clearStressTimers();
      clearReactiveTimers();
      if (ambientBubbleTimerRef.current) clearTimeout(ambientBubbleTimerRef.current);
    };
  }, [clearSwarmTimers, clearStressTimers, clearReactiveTimers]);

  const unfixedCount = useMemo(
    () => simulation.issues.filter((i) => !i.isApplied).length,
    [simulation.issues]
  );

  const projectedSwarmEtaSec = useMemo(
    () => calculateSwarmEtaSeconds(unfixedCount, simulation.totalEstimatedRows),
    [unfixedCount, simulation.totalEstimatedRows]
  );

  const toggleAgentsEnabled = useCallback(() => {
    let nextEnabled = true;
    store.updateSlice("comms", (prev) => {
      nextEnabled = !prev.agentsEnabled;
      return {
        ...prev,
        agentsEnabled: nextEnabled,
      };
    });
    if (!nextEnabled && !swarmRunningRef.current) {
      clearAgentBubbles();
    }
    syncAgentsVisibility();
  }, [store, clearAgentBubbles, syncAgentsVisibility]);

  return {
    store,
    projectedSwarmEtaSec,
    registerPositionsGetter,
    handleNodeDragStart,
    handleNodeDragStop,
    handleUserCanvasChat,
    startSwarmFix,
    togglePauseSwarm,
    cancelSwarm,
    dismissSwarmSummary,
    revertAndReplaySwarm,
    startStressTest,
    stopStressTest,
    toggleStressTest,
    toggleAgentsEnabled,
    resetSwarmForSchema,
    reactToManualFix,
    reactToReset,
    reactToQueryPlan,
    reactToLockAuditorOpen,
  };
}
