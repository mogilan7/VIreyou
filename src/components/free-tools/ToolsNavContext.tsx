'use client';

import { createContext, type ReactNode } from 'react';

/** True when the global navigation should show the free tools section link (decided on the server, env-only). */
export const ToolsNavContext = createContext<boolean>(false);

export function ToolsNavProvider({ visible, children }: { visible: boolean; children: ReactNode }) {
  return <ToolsNavContext.Provider value={visible}>{children}</ToolsNavContext.Provider>;
}
