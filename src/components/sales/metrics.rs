use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{
    figures::{bar_width, conv_line, rate_line, step_rate},
    parse::{count, list, num, opt_text, parse_json, text_of},
};

// ---------------------------------------------------------------------------------------------
// Metrics (the funnel and the templates)
// ---------------------------------------------------------------------------------------------

/// A conversion rate with its interval and the number it stands on.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct Conv {
    pub rate: f64,
    pub lo: f64,
    pub hi: f64,
    pub n: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct StageStat {
    pub id: String,
    pub label_en: String,
    pub label_ar: String,
    pub count: u32,
    pub conv: Option<Conv>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Velocity {
    pub from: String,
    pub to: String,
    pub median_days: Option<f64>,
    pub n: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct VariantStat {
    pub id: String,
    pub lane: String,
    pub active: bool,
    pub sent: u32,
    pub replied: u32,
    pub rate: Option<f64>,
    pub lo: Option<f64>,
    pub hi: Option<f64>,
    /// The reply rate with its interval, "20% [10–35%]"; "—" while nothing was sent.
    pub rate_line: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Cash {
    pub quoted_sar: f64,
    pub collected_sar: f64,
    pub pipeline_sar: f64,
    pub prob_source: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Bottleneck {
    pub stage: String,
    pub conv: Option<f64>,
    pub prior: Option<f64>,
    pub score: f64,
    pub lever_en: String,
    pub lever_ar: String,
    pub action: String,
}

/// One step of the sales line: how many schools, and the share of the step before that gets here, measured or only expected.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct LineStep {
    pub id: String,
    pub count: u32,
    /// Measured, once enough schools entered the step.
    pub rate: Option<Conv>,
    /// An assumption, until it is measured.
    pub expected: Option<f64>,
    /// The bar's width in percent of the biggest step (2 at least for any count).
    pub bar: u32,
    /// The share as written: "20%" measured, "~6.8%" assumed, "" for a step without one.
    pub rate_text: String,
    /// The measured share with its interval and sample, "25% [10–50%] n=8".
    pub rate_title: Option<String>,
}

/// The sales line and its math (hogwarts `src/lib/funnel/line.ts` computes it).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub steps: Vec<LineStep>,
    /// Where the open and paying schools came from.
    pub from_wave: u32,
    pub from_chat: u32,
    pub from_people: u32,
    /// First messages needed for one paying school.
    pub per_paying: f64,
    /// Schools that can still get a first message, and what they are expected to bring.
    pub reachable: u32,
    pub expected_paying: f64,
    pub expected_sar: f64,
    /// At least one rate is still an assumption.
    pub assumed: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Metrics {
    pub as_of: Option<String>,
    pub stages: Vec<StageStat>,
    pub velocity: Vec<Velocity>,
    pub variants: Vec<VariantStat>,
    pub cash: Option<Cash>,
    /// Worst first (the file's order is kept; the screen sorts by score).
    pub bottlenecks: Vec<Bottleneck>,
    /// None when the file is older than the line, or the CRM did not answer when it was written.
    pub line: Option<Line>,
}

fn line_of(v: &Value) -> Option<Line> {
    let l = v.get("line").filter(|l| l.is_object())?;
    let none = Value::Null;
    let (sources, math) = (l.get("sources").unwrap_or(&none), l.get("math").unwrap_or(&none));
    let steps: Vec<LineStep> = list(l, "steps")
        .iter()
        .filter(|s| !text_of(s, "id").is_empty())
        .map(|s| LineStep { id: text_of(s, "id"), count: count(s, "count"), rate: conv_at(s, "rate"), expected: num(s, "expected"), ..LineStep::default() })
        .collect();
    let max = steps.iter().map(|s| s.count).max().unwrap_or(0);
    let steps: Vec<LineStep> = steps
        .into_iter()
        .map(|s| LineStep { bar: bar_width(s.count, max), rate_text: step_rate(s.rate.as_ref(), s.expected), rate_title: s.rate.as_ref().map(conv_line), ..s })
        .collect();
    (!steps.is_empty()).then(|| Line {
        steps,
        from_wave: count(sources, "wave"),
        from_chat: count(sources, "chat"),
        from_people: count(sources, "people"),
        per_paying: num(math, "perPaying").unwrap_or(0.0),
        reachable: count(math, "reachable"),
        expected_paying: num(math, "expectedPaying").unwrap_or(0.0),
        expected_sar: num(math, "expectedSAR").unwrap_or(0.0),
        assumed: math.get("assumed").and_then(Value::as_bool).unwrap_or(true),
    })
}

fn conv_of(v: &Value) -> Option<Conv> {
    conv_at(v, "conv")
}

fn conv_at(v: &Value, key: &str) -> Option<Conv> {
    let c = v.get(key).filter(|c| c.is_object())?;
    Some(Conv { rate: num(c, "rate")?, lo: num(c, "lo").unwrap_or(0.0), hi: num(c, "hi").unwrap_or(1.0), n: count(c, "n") })
}

/// `sales-metrics.json`; a stage without an id is dropped.
#[must_use]
pub fn parse_metrics(text: &str) -> Metrics {
    let Some(v) = parse_json(text) else { return Metrics::default() };
    Metrics {
        as_of: opt_text(&v, "asOf"),
        stages: list(&v, "stages")
            .iter()
            .filter(|s| !text_of(s, "id").is_empty())
            .map(|s| StageStat { id: text_of(s, "id"), label_en: text_of(s, "label_en"), label_ar: text_of(s, "label_ar"), count: count(s, "count"), conv: conv_of(s) })
            .collect(),
        velocity: list(&v, "velocity")
            .iter()
            .map(|x| Velocity { from: text_of(x, "from"), to: text_of(x, "to"), median_days: num(x, "medianDays"), n: count(x, "n") })
            .collect(),
        variants: list(&v, "variants")
            .iter()
            .filter(|x| !text_of(x, "id").is_empty())
            .map(|x| VariantStat {
                id: text_of(x, "id"),
                lane: text_of(x, "lane"),
                active: x.get("active").and_then(Value::as_bool).unwrap_or(false),
                sent: count(x, "sent"),
                replied: count(x, "replied"),
                rate: num(x, "rate"),
                lo: num(x, "lo"),
                hi: num(x, "hi"),
                rate_line: rate_line(num(x, "rate"), num(x, "lo"), num(x, "hi")),
            })
            .collect(),
        cash: v.get("cash").filter(|c| c.is_object()).map(|c| Cash {
            quoted_sar: num(c, "quotedSAR").unwrap_or(0.0),
            collected_sar: num(c, "collectedSAR").unwrap_or(0.0),
            pipeline_sar: num(c, "pipelineSAR").unwrap_or(0.0),
            prob_source: text_of(c, "probSource"),
        }),
        bottlenecks: list(&v, "bottlenecks")
            .iter()
            .filter(|b| !text_of(b, "stage").is_empty())
            .map(|b| Bottleneck {
                stage: text_of(b, "stage"),
                conv: num(b, "conv"),
                prior: num(b, "prior"),
                score: num(b, "score").unwrap_or(0.0),
                lever_en: text_of(b, "lever_en"),
                lever_ar: text_of(b, "lever_ar"),
                action: text_of(b, "action"),
            })
            .collect(),
        line: line_of(&v),
    }
}
