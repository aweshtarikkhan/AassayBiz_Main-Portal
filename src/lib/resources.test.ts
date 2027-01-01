import { describe, expect, it } from "vitest";
import { calculate, lineTotals } from "./calculations";
import { resources } from "./resources";
import { pages } from "./public-search";
import { searchSchema } from "./search-schema";

describe("public resources",()=>{
  it("publishes unique resource metadata and valid related links",()=>{
    expect(pages.size).toBe(8 + resources.length);
    for(const [path,title,description] of resources) {
      expect(pages.get(path)).toEqual([title,description]);
      const related=resources.find(row=>row[0]===path)?.[6];
      if(related)expect(pages.has(related),related).toBe(true);
      expect(searchSchema(path,title,description)["@graph"][2]).toMatchObject({url:"https://aassaybiz.com"+path});
    }
  });
  it("rounds per line in paise and rejects invalid inputs",()=>{
    expect(lineTotals("1.5","0.03","18")).toEqual({base:5,tax:1,total:6});
    expect(lineTotals("2","12.35","18")?.total).toBe(2915);
    expect(lineTotals("0","20","10")).toBeNull();
    expect(lineTotals("2","20","101")).toBeNull();
    expect(calculate("break-even-calculator",["100","1.10","0.10"])?.["Units required"]).toBe(100);
    expect(calculate("break-even-calculator",["100","4","1"])?.["Units required"]).toBe(34);
    expect(calculate("break-even-calculator",["1","4","4"])).toBeNull();
    expect(calculate("salary-calculator",["1","1","3"])).toBeNull();
  });
  it("adds and extracts tax and handles loss, discounts and deductions",()=>{
    expect(calculate("gst-calculator",["1000","18"])).toEqual({Base:1000,GST:180,Total:1180});
    expect(calculate("gst-calculator",["1180","18"],true)?.Base).toBeCloseTo(1000);
    expect(calculate("profit-margin-calculator",["50","60"])?.Margin).toBe(-20);
    expect(calculate("profit-margin-calculator",["0","60"])).toBeNull();
    expect(calculate("discount-calculator",["100","101"])).toBeNull();
    expect(calculate("discount-calculator",["100","20"])?.Savings).toBe(20);
    expect(calculate("salary-calculator",["30000","2000","1500"])?.["Take-home pay"]).toBe(30500);
  });
});
