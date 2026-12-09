import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createBrainStore } from "./brain-store.js";

test("brain memories, lessons, skills and failures persist", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "redro-brain-"));
  const databasePath = path.join(dir, "brain.sqlite");
  const first = createBrainStore({ databasePath, clock: () => 1000 });
  first.remember("preference", "يفضل المستخدم العربية", "user");
  const lesson = first.addLesson("تصحيح الحساب", "استخدم أداة التحقق قبل إعطاء نتيجة رياضية", "حسابات غير بسيطة");
  first.saveSkill("html-safe", "اختبر HTML قبل عرضه", "active");
  first.recordFailure("render", "خطأ في وسم HTML");
  assert.equal(first.search("العربية").length, 1);
  assert.equal(first.pendingLessons().length, 1);
  assert.equal(first.activeSkills()[0].name, "html-safe");
  first.close();

  const second = createBrainStore({ databasePath, clock: () => 2000 });
  assert.equal(second.search("العربية")[0].content, "يفضل المستخدم العربية");
  second.reviewLesson(lesson.id, "approved");
  assert.equal(second.pendingLessons().length, 0);
  assert.match(second.contextFor("العربية"), /يفضل المستخدم العربية/);
  second.close();
  rmSync(dir, { recursive: true, force: true });
});
