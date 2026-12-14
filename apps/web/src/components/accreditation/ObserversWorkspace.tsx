"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getMessages } from "@/messages";
import { AccreditationDesk } from "./AccreditationDesk";
import { GroupSession } from "./GroupSession";
import { RosterImport } from "./RosterImport";

const t = getMessages().accreditation.tabs;

/** Three ways to enrol: one at a time, a room at once, or a whole roster (ADR-004). */
export function ObserversWorkspace() {
  return (
    <Tabs defaultValue="single" className="gap-6">
      <TabsList aria-label={t.label}>
        <TabsTrigger value="single">{t.single}</TabsTrigger>
        <TabsTrigger value="group">{t.group}</TabsTrigger>
        <TabsTrigger value="roster">{t.roster}</TabsTrigger>
      </TabsList>
      <TabsContent value="single">
        <AccreditationDesk />
      </TabsContent>
      <TabsContent value="group">
        <GroupSession />
      </TabsContent>
      <TabsContent value="roster">
        <RosterImport />
      </TabsContent>
    </Tabs>
  );
}
