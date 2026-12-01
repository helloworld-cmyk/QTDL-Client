"use client";

import { useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { StatCards } from "@/components/StatCards";
import { UploaderCard } from "@/components/UploaderCard";
import { QueueList } from "@/components/QueueList";
import { ServerInventory } from "@/components/ServerInventory";
import { SettingsDialog } from "@/components/SettingsDialog";

export function Console() {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <>
      <AppHeader onOpenSettings={() => setSettingsOpen(true)} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
        <StatCards />

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <UploaderCard />
            <QueueList />
          </div>
          <ServerInventory />
        </div>
      </main>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}