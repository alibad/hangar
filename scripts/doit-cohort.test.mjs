import assert from "node:assert/strict";
import test from "node:test";
import { cohort } from "../src/lib/doit-cohort.ts";
const day = 86400000, now = day * 60;
const user = (id, age, excluded=false) => ({id, joined: now-age*day, excluded});
const mark = (id, age, done=false) => ({id, task:"one", at: now-age*day, done});
test("first completion without a start, repeated or deleted items and unmatched records",()=>{
 const r = cohort([user("a",14),user("b",12),user("c",8,true)],
 [mark("a",5,true),mark("a",4,true),mark("b",5),mark("c",2,true),mark("gone",3)],now);
 assert.deepEqual(r.filtered.history,{accounts:2,tasks:2,done:1});
 assert.deepEqual(r.filtered.week,{accounts:2,tasks:1,done:0});
 assert.deepEqual(r.all.history,{accounts:3,tasks:3,done:2});
 assert.equal(r.unmatched,1);
 assert.doesNotMatch(JSON.stringify(r),/gone|accountId/);
});
test("only mature signups enter week 1, including exact boundary and excluding late actions",()=>{
 const r = cohort([user("a",7),user("b",2),user("c",29)],
 [mark("a",0,true),mark("b",1,true),mark("c",21,true),mark("c",29)],now);
 assert.deepEqual(r.all.week,{accounts:2,tasks:2,done:1});
 assert.deepEqual(r.all.recent,{accounts:2,tasks:2,done:2});
});
test("invalid dates and missing item IDs never count, empty cohorts stay empty",()=>{
 const r=cohort([user("a",4,true)],[mark("a",7,true),mark("a",-1),mark("a",NaN),{...mark("a",3),task:""}],now);
 assert.equal(r.invalid,4);
 assert.equal(r.all.history.tasks,0);
 assert.equal(r.filtered.history.accounts,0);
 assert.throws(()=>cohort([user("a",4),user("a",3)],[],now));
});
import {appleTotals} from "./doit-apple.mjs";
test("Apple counts only first downloads and product pages, no invented zeroes",()=>{
 const base="Date\tApp Apple Identifier\tCounts\tSource Type\t";
 const a=base+"Download Type\n2026-11-19\t1234567890\t2\tApp Store search\tFirst-time Download\n2026-12-16\t1234567890\t29\tApp Store search\tRedownload\n2026-12-17\t1234567890\t35\tApp Store search\tFirst-time Download";
 const b=base+"Event\tPage Type\n2026-12-15\t1234567890\t11\tApp Store search\tPage view\tProduct page\n2026-12-15\t1234567890\t20\tApp Store search\tPage view\tDeveloper page";
 const result=appleTotals([a,b],"2026-11-19","2026-12-16","1234567890");
 assert.equal(result.first,2);assert.equal(result.searchFirst,2);
 assert.equal(result.views,11);assert.equal(result.impressions,null);
 assert.throws(()=>appleTotals([a.replace("1234567890","0000")],"2026-11-19","2026-12-16","1234567890"));
});
