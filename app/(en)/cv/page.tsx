import type { Metadata } from "next";
import Link from "next/link";
import { Download, Mail } from "lucide-react";
import Ext from "@/components/ExternalLink";
import { pageMeta } from "@/lib/pageMeta";
import { mergedTotals, prCount } from "@/lib/prCounts";

// The page for hiring readers. It carries the text of the CV PDF, whose source is the hub's assets/cv-2026-12-23/cv.html, and
// links it. CV visits stay their own path in Cloudflare Web Analytics, which drops query strings: a click from the PDF
// arrives with no referrer, a click from this site's footer with ilyasm.dev as referrer.
export const metadata: Metadata = pageMeta(
  "CV",
  "Ilyas Mallah's CV: three podium places in White Circle's Halo competition, open source work in Wasmtime, LLVM, vLLM and Luau, projects and experience, with the PDF to download.",
  "/cv/",
);

// The counts come from data/prs.json, which every build rewrites from GitHub, GitLab, Gerrit and Forgejo.
const MERGED = mergedTotals();
const WASMTIME_MERGED = prCount("bytecodealliance/wasmtime", "merged");
const LUAU_MERGED = prCount("luau-lang/luau", "merged");
// 9022770 only adds his name to AUTHORS.
const CHROMIUM_MERGED = prCount("chromium/src", "merged", [9022770]);
const PDF = "/Ilyas-Mallah-CV.pdf";
const EMAIL = "hello@ilyasm.dev";

function Pr({ repo, n }: { repo: string; n: number }) {
  return <Ext href={`https://github.com/${repo}/pull/${n}`}>#{n}</Ext>;
}

export default function Cv() {
  return (
    <main id="main" className="wrap section page">
      <article className="article cv">
        <header>
          <span className="tag tag-soft">CV</span>
          <h1>Ilyas Mallah</h1>
          <p className="cv-role">Software engineer · The Netherlands · Open to remote work</p>
          <p className="case-lede">
            I co-founded and sold a Roblox game that now has 73 million visits. These days I work on AI training, compilers and
            security.
          </p>
          <div className="cta-row cv-actions">
            <a className="button" href={PDF} download>
              <Download size={17} strokeWidth={2} aria-hidden="true" />
              Download the CV (PDF)
            </a>
            <a className="button button-quiet" href={`mailto:${EMAIL}`}>
              <Mail size={17} strokeWidth={2} aria-hidden="true" />
              {EMAIL}
            </a>
          </div>
          <p className="cv-links">
            <Ext href="https://www.linkedin.com/in/ilyas-mallah">LinkedIn</Ext>
            <Ext href="https://github.com/ilyas-mallah">GitHub</Ext>
          </p>
        </header>

        <section className="cv-part" aria-labelledby="cv-halo">
          <h2 className="cv-h" id="cv-halo">
            Halo, December 2026
          </h2>
          <ul className="cv-list">
            <li>
              <p className="cv-entry">
                <span>
                  <strong>2nd, 2nd and 3rd place</strong> in White Circle&apos;s AI training competition
                </span>
                <span className="cv-when">Team lead of four</span>
              </p>
              <ul>
                <li>
                  gpt-oss, 2nd place: one training step went from 0.476 to 0.242 seconds, 1.98x faster.
                </li>
                <li>
                  Nemotron, 2nd place: from 2.38 to 0.34 seconds, 7.04x faster.
                </li>
                <li>
                  Mistral, 3rd place: from 4.35 to 0.55 seconds, 7.96x faster.
                </li>
                <li>
                  1,011 teams took part. We entered all seven models and made every one at least 1.98x faster, measured with the organizers&apos; benchmark kit.
                </li>
                <li>
                  We took out the padding, which was 56% of what the GPUs processed on gpt-oss, and wrote the GPU kernels that Halo didn&apos;t have for Nemotron&apos;s Mamba layers.
                </li>
                <li>
                  <Ext href="https://optimizing-halo.lovable.app">Write-ups</Ext> and <Ext href="https://github.com/ilyas-mallah/halo">code</Ext>
                </li>
              </ul>
            </li>
          </ul>
        </section>

        <section className="cv-part" aria-labelledby="cv-experience">
          <h2 className="cv-h" id="cv-experience">
            Experience
          </h2>
          <ul className="cv-list">
            <li>
              <p className="cv-entry">
                <span>
                  <strong>Rolantir</strong>, analytics for the Roblox games market
                </span>
                <span className="cv-when">Co-founder, June 2026 to now</span>
              </p>
              <ul>
                <li>
                  Built almost all of the backend, which tracks over 1.3 million games.
                </li>
                <li>
                  Moved the live 13.9 GB database to TimescaleDB with its full history.
                </li>
                <li>
                  Later rewrote how hourly charts of things like growth are calculated, from 400 to 900 ms down to 3 to 8 ms.{" "}
                  <Link href="/work/rolantir/">The case study</Link>
                </li>
              </ul>
            </li>
            <li>
              <p className="cv-entry">
                <span>
                  <strong>Dig It</strong>, a Roblox game
                </span>
                <span className="cv-when">Co-founder, October 2024 to March 2025</span>
              </p>
              <ul>
                <li>
                  Design, backend programming and running it live, with over 27,000 people playing at once at its peak.
                </li>
                <li>
                  Led the negotiation when we sold it.
                </li>
              </ul>
            </li>
          </ul>
        </section>

        <section className="cv-part" aria-labelledby="cv-oss">
          <h2 className="cv-h" id="cv-oss">
            Open source
          </h2>
          <ul className="cv-list">
            <li>
              <p>
                {MERGED.changes} changes merged in {MERGED.projects} projects.
              </p>
            </li>
            <li>
              <p className="cv-entry">
                <span>
                  <strong>Wasmtime</strong>
                </span>
                <span className="cv-when">{WASMTIME_MERGED} merged</span>
              </p>
              <ul>
                <li>
                  Credited reporter of a critical vulnerability, rated 9.9 out of 10. On ARM, a WebAssembly program could break out of its
                  sandbox (
                  <Ext href="https://github.com/bytecodealliance/wasmtime/security/advisories/GHSA-mghf-wjfp-p5xm">CVE-2026-115893</Ext>).
                </li>
                <li>
                  The biggest change keeps constants out of executable memory (<Pr repo="bytecodealliance/wasmtime" n={15344} />).
                </li>
              </ul>
            </li>
            <li>
              <p className="cv-entry">
                <span>
                  <strong>LLVM</strong>
                </span>
                <span className="cv-when">{prCount("llvm/llvm-project", "merged")} merged</span>
              </p>
              <ul>
                <li>
                  Fixed wrong machine code from Clang. With stack clash protection on, some functions read garbage instead of the numbers they
                  were given (<Pr repo="llvm/llvm-project" n={234871} />).
                </li>
              </ul>
            </li>
            <li>
              <p className="cv-entry">
                <span>
                  <strong>vLLM</strong>
                </span>
                <span className="cv-when">{prCount("vllm-project/vllm", "merged")} merged</span>
              </p>
              <ul>
                <li>
                  Fixed how it picks a GPU kernel for FP8 models. That gives 17 to 52% more tokens per second on an H100 with DeepGEMM off,
                  which isn&apos;t the default (<Pr repo="vllm-project/vllm" n={60464} />).
                </li>
              </ul>
            </li>
            <li>
              <p className="cv-entry">
                <span>
                  <strong>Luau</strong>, the language Roblox games are written in
                </span>
                <span className="cv-when">{LUAU_MERGED} merged</span>
              </p>
              <ul>
                <li>
                  Changes in its native code generator and type checker, such as a register allocator bug that gave wrong values.
                </li>
              </ul>
            </li>
            <li>
              <p className="cv-entry">
                <span>
                  <strong>Chromium and libwebp</strong>
                </span>
                <span className="cv-when">{CHROMIUM_MERGED} and {prCount("webm/libwebp", "merged")} merged</span>
              </p>
              <ul>
                <li>
                  Memory safety. The Chromium changes mostly replace unchecked pointer code, and libwebp&apos;s mux library got bounds checks (
                  <Ext href="https://chromium-review.googlesource.com/c/webm/libwebp/+/8645511">8645511</Ext>).
                </li>
              </ul>
            </li>
            <li>
              <p>Also in Envoy, FFmpeg, protobuf, zstd, ONNX, SGLang, libarchive, liburing, mruby and wabt.</p>
            </li>
          </ul>
        </section>

        <section className="cv-part" aria-labelledby="cv-projects">
          <h2 className="cv-h" id="cv-projects">
            Own projects
          </h2>
          <ul className="cv-list">
            <li>
              <p>
                <strong>Ulana</strong> (private for now): compiler from WebAssembly to Luau, Roblox&apos;s language. SQLite, QuickJS, jq and zstd run in it with the same output as in Wasmtime.
              </p>
            </li>
            <li>
              <p>
                <strong>Ganglion</strong> (private for now): simulates all 165,122 neurons of a fruit fly on one RTX 3070 Ti. One second of fly takes 0.37 seconds. Rust and CUDA.
              </p>
            </li>
            <li>
              <p>
                <strong>Olelo</strong> (<Ext href="https://github.com/ilyas-mallah/olelo-luau">Luau version</Ext>): language model engine in C++ and CUDA. Same top token as llama.cpp at 2,563 of 2,569 positions, on models up to 70B.
              </p>
            </li>
            <li>
              <p>
                <strong>Wombat</strong> (<Ext href="https://github.com/ilyas-mallah/wombat">code</Ext>): chess engine without search. With 8 thinking steps it beat its own 1 step version in 281 of 300 games.
              </p>
            </li>
          </ul>
        </section>

        <section className="cv-part" aria-labelledby="cv-skills">
          <h2 className="cv-h" id="cv-skills">
            Skills
          </h2>
          <dl className="cv-skills">
            <div>
              <dt>Programming</dt>
              <dd>C++, C, Rust, CUDA, Python, TypeScript, Luau, C#</dd>
            </div>
            <div>
              <dt>Tools</dt>
              <dd>PyTorch, Triton, Nsight Compute, perf, PostgreSQL, Docker</dd>
            </div>
            <div>
              <dt>Spoken</dt>
              <dd>Dutch and English</dd>
            </div>
          </dl>
        </section>

        <section className="cv-part" aria-labelledby="cv-education">
          <h2 className="cv-h" id="cv-education">
            Education
          </h2>
          <ul className="cv-list">
            <li>
              <p className="cv-entry">
                <span>
                  <strong>Utrecht University</strong>, BSc Computer Science
                </span>
                <span className="cv-when">2024 to early 2028</span>
              </p>
              <ul>
                <li>
                  Average grade 8 out of 10, minor in Entrepreneurship.
                </li>
              </ul>
            </li>
          </ul>
        </section>

        <p className="report-cta">
          <a className="button" href={PDF} download>
            <Download size={17} strokeWidth={2} aria-hidden="true" />
            Download the CV (PDF)
          </a>
        </p>
      </article>
    </main>
  );
}
