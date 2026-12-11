import { describe, expect, it } from "vitest";
import { formatTransferPlatforms, isUrbanLine, railProfiles, sncfFare, sncfPlatform, sncfTrainName, sncfTrainNumber, sncfTrainType } from "@/src/utils/sncf-display";

const pm = (mode: string) => [{ type: "physical_mode", id: `physical_mode:${mode}` }];

const tgv = {
  commercial_mode: "Train",
  label: "601A",
  code: "601A",
  headsign: "Paris Gare de Lyon Hall 1 - 2",
  trip_short_name: "6608",
  name: "Paris - Lyon TGV",
};
const ter = { commercial_mode: "TER", label: "K6", trip_short_name: "17609", headsign: "Grenoble", name: "Lyon Part Dieu - Grenoble" };
const intercites = { commercial_mode: "Intercités", label: "560B", trip_short_name: "3619", name: "Paris - Toulouse" };
const rer = { commercial_mode: "RER", label: "B", trip_short_name: "ERAS75", name: "B" };
const oldFormat = { commercial_mode: "TGV INOUI", label: "TGV INOUI", headsign: "6608" };

describe("SNCF section display (format of 24 November 2026)", () => {
  it("names the train family", () => {
    expect(sncfTrainType(tgv, pm("LongDistanceTrain"))).toBe("TGV");
    expect(sncfTrainType(ter, pm("LocalTrain"))).toBe("TER");
    expect(sncfTrainType(intercites, pm("LongDistanceTrain"))).toBe("Intercités");
    expect(sncfTrainType(oldFormat, undefined)).toBe("TGV INOUI");
    expect(sncfTrainType({ commercial_mode: "Train" }, pm("LocalTrain"))).toBe("Train");
  });

  it("reads the train number from trip_short_name, not the destination", () => {
    expect(sncfTrainNumber(tgv)).toBe("6608");
    expect(sncfTrainNumber(ter)).toBe("17609");
    expect(sncfTrainNumber(oldFormat)).toBe("6608");
    expect(sncfTrainNumber(rer)).toBe("");
  });

  it("keeps the line letter for urban lines only", () => {
    expect(sncfTrainName(tgv, pm("LongDistanceTrain"))).toBe("TGV");
    expect(sncfTrainName(ter, pm("LocalTrain"))).toBe("TER");
    expect(sncfTrainName(rer, pm("RapidTransit"))).toBe("RER B");
  });

  it("ignores a fare the API did not find", () => {
    expect(sncfFare({ found: false, total: { value: "0.0" } })).toBeUndefined();
    expect(sncfFare({ found: true, total: { value: "4500" } })).toBe(45);
    expect(sncfFare(undefined)).toBeUndefined();
  });
});

describe("rail routing profiles", () => {
  it("tries the high-speed profile first for a TGV", () => {
    expect(railProfiles("TGV")[0]).toBe("tgv_all");
    expect(railProfiles("TER")).toEqual(["all_tracks", "non_tgv", "tgv_all"]);
  });

  it("treats urban lines apart", () => {
    expect(isUrbanLine("RER")).toBe(true);
    expect(isUrbanLine("Métro")).toBe(true);
    expect(isUrbanLine("TGV")).toBe(false);
  });
});

describe("SNCF platform extraction and transfer formatting", () => {
  it("extracts platform_code from from/to stop_point", () => {
    const section = {
      from: { stop_point: { platform_code: " 3 " } },
      to: { stop_point: { platform_code: "A" } },
    };
    expect(sncfPlatform(section, "from")).toBe("3");
    expect(sncfPlatform(section, "to")).toBe("A");
  });

  it("falls back to first/last stop_date_times when from/to stop_point lacks platform_code", () => {
    const section = {
      from: { stop_point: { platform_code: "" } },
      to: {},
      stop_date_times: [
        { stop_point: { platform_code: "12" } },
        { stop_point: { platform_code: "5" } },
        { stop_point: { platform_code: "B" } },
      ],
    };
    expect(sncfPlatform(section, "from")).toBe("12");
    expect(sncfPlatform(section, "to")).toBe("B");
  });

  it("returns undefined when platform_code is missing or blank", () => {
    expect(sncfPlatform(undefined, "from")).toBeUndefined();
    expect(sncfPlatform({ from: { stop_point: { platform_code: "   " } } }, "from")).toBeUndefined();
  });

  it("formats transfer platforms for both, one, or neither side", () => {
    expect(formatTransferPlatforms("A", "3")).toBe("Arrivée voie A → Départ voie 3");
    expect(formatTransferPlatforms("A", undefined)).toBe("Arrivée voie A");
    expect(formatTransferPlatforms(undefined, "3")).toBe("Départ voie 3");
    expect(formatTransferPlatforms("", "  ")).toBeNull();
  });
});
