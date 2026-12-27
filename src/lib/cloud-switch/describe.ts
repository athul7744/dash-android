import type { MergeSummary } from "./merge-plan";

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

/** "3 tasks, 1 note and 40 logged hours" */
export function describeUploads({ uploads }: MergeSummary): string {
  const parts = [
    [uploads.tasks, count(uploads.tasks, "task")],
    [uploads.notes, count(uploads.notes, "note")],
    [uploads.journalDays, count(uploads.journalDays, "journal day")],
    [uploads.items, count(uploads.items, "saved item")],
    [uploads.hours, count(uploads.hours, "logged hour")],
    [uploads.ratings, count(uploads.ratings, "day rating")],
    [uploads.files, count(uploads.files, "file")],
    [uploads.tags, count(uploads.tags, "tag")],
    [uploads.activities, count(uploads.activities, "activity", "activities")],
    [uploads.moods, count(uploads.moods, "mood")],
    [uploads.properties, count(uploads.properties, "note property", "note properties")],
  ].flatMap(([n, text]) => (n ? [text as string] : []));
  if (parts.length === 0) return "";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

const names = (list: string[]) => (list.length > 3 ? `${list.slice(0, 3).join(", ")} and ${list.length - 3} more` : list.join(", "));

/** What changes when both sides have data, a line each. Conflicts are apart: they need a choice. */
export function describeMerge(summary: MergeSummary): string[] {
  const { joined, sharedJournalDays, renamedMoods, renamedNotes } = summary;
  const lines: string[] = [];
  if (joined.tags.length) lines.push(`${count(joined.tags.length, "tag")} with the same name will join: ${names(joined.tags)}.`);
  if (joined.activities.length) lines.push(`${count(joined.activities.length, "activity", "activities")} you have in both will keep the account's color: ${names(joined.activities)}.`);
  if (joined.moods) lines.push(`${count(joined.moods, "mood")} will use the account's name and color.`);
  if (renamedMoods.length) lines.push(`Moods that change name: ${names(renamedMoods.map((m) => `${m.from} becomes ${m.to}`))}.`);
  if (joined.properties.length) lines.push(`${count(joined.properties.length, "note property", "note properties")} will join: ${names(joined.properties)}.`);
  if (sharedJournalDays) lines.push(`${count(sharedJournalDays, "journal day")} written in both will keep both entries, this device's below.`);
  if (renamedNotes.length) lines.push(`${count(renamedNotes.length, "note")} with a title the account already uses will get "(this device)" added: ${names(renamedNotes)}.`);
  return lines;
}
