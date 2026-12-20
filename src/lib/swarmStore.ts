"use client";

import { useSyncExternalStore } from "react";
import {
  computeAgentBounds,
  createInitialStressState,
  createInitialSwarmState,
  type AgentBounds,
  type AgentCursorState,
  type AgentId,
  type AgentLogEntry,
  type StressTelemetryState,
  type SwarmRunState,
  type SwarmSummary,
} from "@/lib/agentSwarm";

export type NodeAgentAction = "scanning" | "fixing" | "stressed";

export interface AgentsSlice {
  agents: Record<AgentId, AgentCursorState>;
  bounds: AgentBounds;
  visible: boolean;
}

export interface SwarmSlice {
  swarmState: SwarmRunState;
  swarmSummary: SwarmSummary | null;
}

export interface CommsSlice {
  commsLog: AgentLogEntry[];
  agentsEnabled: boolean;
}

export interface CanvasSignalsSlice {
  activeNodeActions: Record<string, NodeAgentAction>;
  isStressTesting: boolean;
}

export interface SwarmSlicesMap {
  agents: AgentsSlice;
  swarm: SwarmSlice;
  stress: StressTelemetryState;
  comms: CommsSlice;
  canvasSignals: CanvasSignalsSlice;
}

export type SwarmChannel = keyof SwarmSlicesMap;

type Listener = () => void;

export class SwarmStore {
  private slices: SwarmSlicesMap;
  private listeners: Record<SwarmChannel, Set<Listener>> = {
    agents: new Set(),
    swarm: new Set(),
    stress: new Set(),
    comms: new Set(),
    canvasSignals: new Set(),
  };

  constructor(
    initialAgents: Record<AgentId, AgentCursorState>,
    initialPositions: Record<string, { x: number; y: number }> = {}
  ) {
    this.slices = {
      agents: {
        agents: initialAgents,
        bounds: computeAgentBounds(initialPositions),
        visible: true,
      },
      swarm: {
        swarmState: createInitialSwarmState(),
        swarmSummary: null,
      },
      stress: createInitialStressState(),
      comms: {
        commsLog: [],
        agentsEnabled: true,
      },
      canvasSignals: {
        activeNodeActions: {},
        isStressTesting: false,
      },
    };
  }

  subscribe(channel: SwarmChannel, listener: Listener): () => void {
    this.listeners[channel].add(listener);
    return () => {
      this.listeners[channel].delete(listener);
    };
  }

  private emit(channel: SwarmChannel): void {
    for (const listener of this.listeners[channel]) {
      listener();
    }
  }

  getSlice<K extends SwarmChannel>(channel: K): SwarmSlicesMap[K] {
    return this.slices[channel];
  }

  setSlice<K extends SwarmChannel>(channel: K, next: SwarmSlicesMap[K]): void {
    if (Object.is(this.slices[channel], next)) return;
    this.slices[channel] = next;
    this.emit(channel);
  }

  updateSlice<K extends SwarmChannel>(
    channel: K,
    updater: (prev: SwarmSlicesMap[K]) => SwarmSlicesMap[K]
  ): void {
    const prev = this.slices[channel];
    const next = updater(prev);
    if (Object.is(prev, next)) return;
    this.slices[channel] = next;
    this.emit(channel);
  }
}

export function useSwarmSlice<K extends SwarmChannel>(
  store: SwarmStore,
  channel: K
): SwarmSlicesMap[K] {
  return useSyncExternalStore(
    (onStoreChange) => store.subscribe(channel, onStoreChange),
    () => store.getSlice(channel),
    () => store.getSlice(channel)
  );
}
