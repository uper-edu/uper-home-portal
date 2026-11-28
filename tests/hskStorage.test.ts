import {selectVisitorScope, visitorKey} from '../src/services/visitorScope';
selectVisitorScope('a'.repeat(64));
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { newHskAttempt, gradeHskAttempt } from "../src/data/hskAssessment";
import { getVersionQuestions } from "../src/data/hskAssessmentVersions";
import {
  readHskDraft,
  readHskDraftProgress,
  hasHskDraft,
  writeHskDraft,
  readHskHistory,
  writeHskResult,
  clearHskDraft,
} from "../src/services/hskAttemptStorage";
test("versioned local drafts restore item/skip/replay state, reject incompatible data and preserve chronological history", () => {
  const values = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) || null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  });
  try {
    const attempt = newHskAttempt("full", randomUUID());
    attempt.answers[1] = null;
    attempt.answers[2] = "B";
    attempt.plays[1] = 2;
    assert.equal(
      writeHskDraft({ attempt, currentIdx: 1, reviewing: false }),
      true,
    );
    assert.deepEqual(readHskDraft(), {
      attempt,
      currentIdx: 1,
      reviewing: false,
    });
    assert.deepEqual(readHskDraftProgress(), {answered:1,total:50,reviewing:false});
    values.set(
      visitorKey("uper_hsk_draft_v2"),
      JSON.stringify({
        attempt: { ...attempt, examVersion: "old" },
        currentIdx: 1,
      }),
    );
    assert.equal(readHskDraft(), null);
    assert.equal(readHskDraftProgress(), null);
    const first = { ...attempt, completedAt: new Date().toISOString() };
    const second = {
      ...first,
      attemptId: randomUUID(),
      completedAt: new Date(Date.now() + 1000).toISOString(),
    };
    const newer = gradeHskAttempt(second, "id");
    assert.equal(writeHskResult(newer), true);
    assert.equal(writeHskResult(gradeHskAttempt(first, "zh")), true);
    assert.equal(readHskHistory("en")[0].attempt.attemptId, second.attemptId);
    assert.equal(readHskHistory().length, 2);
    writeHskResult({ ...newer, saveStatus: "saved" });
    assert.equal(readHskHistory()[0].saveStatus, "saved");
    assert.equal(readHskHistory().length, 2);
    clearHskDraft();
    assert.equal(readHskDraft(), null);
    values.set(visitorKey("uper_hsk_draft_v2"), "bad json");
    assert.equal(readHskDraft(), null);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: () => {
          throw Error("disabled");
        },
        setItem: () => {
          throw Error("disabled");
        },
      },
    });
    assert.equal(
      writeHskDraft({ attempt, currentIdx: 0, reviewing: false }),
      false,
    );
    assert.equal(writeHskResult(newer), false);
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else delete (globalThis as any).localStorage;
  }
});

test("the draft indicator reuses validation only while the scoped draft and clock remain valid", t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const values=new Map<string,string>();
  let failRead=false;
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:(key:string)=>{
      if(failRead)throw Error("storage unavailable");
      return values.get(key)??null;
    },
    setItem:(key:string,value:string)=>values.set(key,value),
    removeItem:(key:string)=>values.delete(key),
  }});
  t.after(()=>{
    selectVisitorScope("a".repeat(64));
    if(previous)Object.defineProperty(globalThis,"localStorage",previous);
    else Reflect.deleteProperty(globalThis,"localStorage");
  });
  const attempt=newHskAttempt("full",randomUUID());
  const key=visitorKey("uper_hsk_draft_v2");
  writeHskDraft({attempt,currentIdx:2,reviewing:false});
  const serialized=values.get(key);
  const originalParse=JSON.parse;
  let reads=0;
  t.mock.method(JSON,"parse",(value:string)=>{
    if(value===serialized)reads++;
    return originalParse(value);
  });
  for(let i=0;i<30;i++)assert.equal(hasHskDraft(),true);
  assert.equal(reads,1);
  assert.equal(readHskDraft()?.currentIdx,2);
  writeHskDraft({attempt,currentIdx:999,reviewing:false});
  assert.equal(hasHskDraft(),false);
  values.set(key,serialized!);
  assert.equal(hasHskDraft(),true);
  const clock=t.mock.method(Date,"now",()=>Date.parse(attempt.startedAt)-301000);
  assert.equal(hasHskDraft(),false);
  clock.mock.restore();
  assert.equal(hasHskDraft(),true);
  failRead=true;
  assert.equal(hasHskDraft(),false);
  failRead=false;
  selectVisitorScope("b".repeat(64));
  assert.equal(hasHskDraft(),false);
  selectVisitorScope("a".repeat(64));
  assert.equal(hasHskDraft(),true);
  clearHskDraft(attempt.attemptId);
  assert.equal(hasHskDraft(),false);

  const quick=newHskAttempt("express",randomUUID());
  const [answered,skipped]=getVersionQuestions("express",quick.examVersion,quick.scoringVersion);
  writeHskDraft({attempt:quick,currentIdx:0,reviewing:false});
  assert.deepEqual(readHskDraftProgress(),{answered:0,total:15,reviewing:false});
  quick.answers[answered.id]=answered.options[0].id;
  quick.answers[skipped.id]=null;
  writeHskDraft({attempt:quick,currentIdx:14,reviewing:true});
  assert.deepEqual(readHskDraftProgress(),{answered:1,total:15,reviewing:true});
});

import { getStudentContext } from "../src/services/studentProfileStorage";
test("unscoped legacy context stays stored without being assigned to the current visitor", () => {
  const original = Object.getOwnPropertyDescriptors(globalThis);
  const items = new Map<string, string>();
  const storage = {
    getItem: (k: string) => items.get(k) || null,
    setItem: (k: string, v: string) => items.set(k, v),
  };
  Object.assign(globalThis, {
    window: {},
    localStorage: storage,
    sessionStorage: { getItem: () => null },
  });
  try {
    items.set(
      "uper_lead_profile",
      JSON.stringify({
        fullName: "Legacy QA",
        quizScore: 22,
        totalQuestions: 22,
      }),
    );
    const migrated = getStudentContext();
    assert.equal(migrated, null);
    assert.ok(items.has('uper_lead_profile'));
    assert.equal(migrated?.assessment?.questionCount, undefined);
    assert.equal(migrated?.assessment?.maxScore, undefined);
    items.set(
      "uper_unified_student_context",
      JSON.stringify({
        assessment: { completed: true, score: 20, total: 100 },
        lastUpdated: "legacy",
      }),
    );
    assert.equal(
      getStudentContext()?.assessment?.saveStatus,
      undefined,
    );
    assert.ok(items.has('uper_unified_student_context'));
  } finally {
    for (const k of ["window", "localStorage", "sessionStorage"])
      if (original[k]) Object.defineProperty(globalThis, k, original[k]);
      else delete (globalThis as any)[k];
  }
});
