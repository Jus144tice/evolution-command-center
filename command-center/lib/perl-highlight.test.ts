import { describe, it, expect } from "vitest";
import { escapeHtml, highlightLine, COLOR } from "./perl-highlight";

describe("escapeHtml", () => {
  it("escapes HTML-significant characters", () => {
    expect(escapeHtml("a < b && c > d")).toBe("a &lt; b &amp;&amp; c &gt; d");
  });
});

describe("highlightLine", () => {
  it("returns a non-breaking space for empty lines", () => {
    expect(highlightLine("")).toBe("&nbsp;");
  });

  it("colors comments", () => {
    const html = highlightLine("# a comment");
    expect(html).toContain(`color:${COLOR.comment}`);
    expect(html).toContain("# a comment");
  });

  it("colors keywords, variables, strings and numbers", () => {
    const html = highlightLine('my $x = "hi";');
    expect(html).toContain(`color:${COLOR.keyword}`); // my
    expect(html).toContain(`color:${COLOR.variable}`); // $x
    expect(html).toContain(`color:${COLOR.string}`); // "hi"
    const num = highlightLine("rand(3)");
    expect(num).toContain(`color:${COLOR.number}`); // 3
  });

  it("escapes HTML inside code so it cannot inject markup", () => {
    const html = highlightLine("print $a < $b;");
    expect(html).toContain("&lt;");
    expect(html).not.toContain("<script");
  });

  it("does not loop forever on tricky input", () => {
    // a line with many tokens should terminate and contain the variable span
    const html = highlightLine("my @pool = split //, $alphabet; # build pool");
    expect(html).toContain(`color:${COLOR.comment}`);
    expect(html.length).toBeGreaterThan(0);
  });
});
