import { agentDeviceAdapter } from '@layout-oracle/adapter-agent-device';
import { domAdapter } from '@layout-oracle/adapter-dom';
import { readRunInfo, type UiAdapter } from '@layout-oracle/core';

/** Every source of UI that a run can come from. A new one is added here. */
const ADAPTERS: readonly UiAdapter[] = [agentDeviceAdapter, domAdapter];

/** The adapter for a run, by the `source` in its run.json. Runs from before there were several do not name theirs. */
export function adapterFor(dir: string): UiAdapter {
  const { source = agentDeviceAdapter.source } = readRunInfo(dir);
  const adapter = ADAPTERS.find((one) => one.source === source);
  if (!adapter) throw new Error(`${dir}: there is no adapter for the source "${source}", only for ${ADAPTERS.map((one) => one.source).join(', ')}`);
  return adapter;
}
