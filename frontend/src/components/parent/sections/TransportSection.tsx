"use client";

import { Bus } from "@phosphor-icons/react";
import { DashboardTheme } from "../../../types/theme";

/**
 * Bus routes are not set up on the server yet. This section used to show a made-up
 * driver, phone number and bus, which a parent could have called. It now says so.
 */
export default function TransportSection({ theme }: { theme: DashboardTheme }) {
  return (
    <div
      style={{
        background: theme.cardBg,
        border: `1px dashed ${theme.border}`,
        borderRadius: 16,
        padding: "56px 24px",
        textAlign: "center",
      }}
    >
      <div
        style={{
          width: 44, height: 44, borderRadius: 12, margin: "0 auto 12px",
          background: theme.isDark ? "rgba(232,131,42,0.16)" : "#FDEBD3", color: "#B8621A",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        <Bus size={22} weight="duotone" />
      </div>
      <p style={{ fontSize: 15, fontWeight: 700, color: theme.text }}>Transport details are not available yet</p>
      <p style={{ fontSize: 13, color: theme.textMuted, margin: "6px auto 0", maxWidth: 420, lineHeight: 1.5 }}>
        Your child&apos;s bus route, pick-up time and driver will appear here once the school adds them. For now, please contact the school office.
      </p>
    </div>
  );
}
