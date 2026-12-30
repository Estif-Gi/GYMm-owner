import { useEffect } from "react";
import { io, type Socket } from "socket.io-client";
import { api, base } from "./api";
import { invalidateCache } from "./cache";

function socketOrigin(): string {
  try {
    return new URL(base, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
}

export function useRealtimeSync(userId?: string | null): void {
  useEffect(() => {
    const token = api.getAccessToken();
    if (!userId || !token) return;

    const socket: Socket = io(socketOrigin(), {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnectionAttempts: 5,
    });

    socket.on("attendance:checked_in", (p: { gymId?: string }) => {
      if (!p?.gymId) return;
      invalidateCache(`/gyms/${p.gymId}/reports/attendance`);
      invalidateCache(`/gyms/${p.gymId}/members`);
    });

    socket.on("payment:recorded", (p: { gymId?: string }) => {
      if (!p?.gymId) return;
      invalidateCache(`/gyms/${p.gymId}/payments`);
      invalidateCache(`/gyms/${p.gymId}/members`);
      invalidateCache(`/gyms/${p.gymId}/reports/`);
    });

    socket.on("payment:voided", (p: { gymId?: string }) => {
      if (!p?.gymId) return;
      invalidateCache(`/gyms/${p.gymId}/payments`);
      invalidateCache(`/gyms/${p.gymId}/members`);
      invalidateCache(`/gyms/${p.gymId}/reports/`);
    });

    socket.on("member:updated", (p: { gymId?: string }) => {
      if (!p?.gymId) return;
      invalidateCache(`/gyms/${p.gymId}/members`);
      invalidateCache(`/gyms/${p.gymId}/trainers`);
      invalidateCache(`/gyms/${p.gymId}/cashiers`);
    });

    socket.on("session:updated", (p: { gymId?: string }) => {
      if (!p?.gymId) return;
      invalidateCache(`/gyms/${p.gymId}/sessions`);
    });

    socket.on("resource:updated", (p: { gymId?: string; route?: string }) => {
      if (!p?.gymId || !p?.route) return;
      invalidateCache(`/gyms/${p.gymId}/${p.route}`);
    });

    socket.on("notification:new", () => {
      invalidateCache("/me/notifications");
    });

    return () => {
      socket.disconnect();
    };
  }, [userId]);
}
