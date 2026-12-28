import type { Guide } from "./guide-types";

export const brainstormingRulesGuideEn: Guide = {
  slug: "brainstorming-rules",
  title: "Brainstorming Rules: Osborn's 4 Rules, and Online Tips | Idea Boost",
  heading:
    "Brainstorming rules: Osborn's four rules, IDEO's seven, and how to keep them in remote sessions",
  description:
    "Osborn's four brainstorming rules—defer judgment, wild ideas, quantity, combine and improve—plus IDEO's seven rules and how to keep them online.",
  summary:
    "The classic brainstorming rules come from Alex Osborn, who invented brainstorming: (1) defer judgment, (2) welcome wild ideas, (3) go for quantity, and (4) combine and improve on others' ideas. Their shared purpose is to separate generating ideas from judging them. In remote sessions, rules alone are easy to break, so build them into the process: give everyone silent writing time, hide others' notes until sharing, and use a timer.",
  keywords: [
    "brainstorming rules",
    "rules of brainstorming",
    "Osborn brainstorming rules",
  ],
  datePublished: "2026-12-03",
  dateModified: "2026-12-03",
  howTo: { sectionId: "online", totalTime: "PT30M" },
  sections: [
    {
      id: "four-rules",
      heading: "Osborn's four rules of brainstorming",
      blocks: [
        {
          kind: "paragraph",
          text: "Brainstorming was created by Alex F. Osborn of the advertising agency BBDO and popularized in his book Applied Imagination. The book builds on the principle of “deferment of judgment” and sets out four rules:",
        },
        {
          kind: "table",
          caption: "Osborn's four brainstorming rules and why they matter",
          head: ["Rule", "What it means", "Why"],
          rows: [
            [
              "Defer judgment",
              "No evaluating ideas—yours or anyone else's—until generation is over",
              "Fear of criticism makes people drop ideas before saying them",
            ],
            [
              "Welcome wild ideas",
              "Unusual or impractical ideas are encouraged",
              "A wild idea can be tamed later; safe ideas rarely grow",
            ],
            [
              "Go for quantity",
              "Aim for as many ideas as possible",
              "The more ideas, the better the odds of a good one",
            ],
            [
              "Combine and improve",
              "Build on, merge, and tweak others' ideas",
              "Other people's ideas trigger ones you would not reach alone",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "Judgment is not banned—it is postponed until the selection step, after all ideas are out.",
        },
      ],
    },
    {
      id: "broken",
      heading: "When the rules get broken, and what to say",
      blocks: [
        {
          kind: "table",
          caption: "Common rule violations and how to redirect them",
          head: ["What happens", "Rule broken", "What to say instead"],
          rows: [
            [
              "“But we'd never get budget for that.”",
              "Defer judgment",
              "“What would a zero-budget version look like?”",
            ],
            [
              "“This is probably dumb, but…”",
              "Welcome wild ideas",
              "Say up front: “Dumb ideas are welcome today.”",
            ],
            [
              "The group starts detailing the first decent idea",
              "Go for quantity",
              "“Let's park it on a note and get ten more first.”",
            ],
            [
              "Everyone goes quiet after the manager speaks",
              "Combine and improve",
              "“How could we build on that?”",
            ],
            [
              "Someone withdraws their own idea right away",
              "Defer judgment (self-criticism)",
              "Keep it on the board; decide later as a group",
            ],
          ],
        },
      ],
    },
    {
      id: "ideo",
      heading: "IDEO's seven brainstorming rules",
      blocks: [
        {
          kind: "paragraph",
          text: "The design firm IDEO publishes seven brainstorming rules. They cover Osborn's four and add three rules about running the session.",
        },
        {
          kind: "table",
          caption: "IDEO's seven rules mapped to Osborn's four",
          head: ["IDEO rule", "Osborn rule"],
          rows: [
            ["1. Defer judgement", "Defer judgment"],
            ["2. Encourage wild ideas", "Welcome wild ideas"],
            ["3. Build on the ideas of others", "Combine and improve"],
            ["4. Stay focused on the topic", "(facilitation rule)"],
            ["5. One conversation at a time", "(facilitation rule)"],
            ["6. Be visual", "(facilitation rule)"],
            ["7. Go for quantity", "Go for quantity"],
          ],
        },
      ],
    },
    {
      id: "why-silent",
      heading: "Why talking it out loses ideas even with the rules",
      blocks: [
        {
          kind: "paragraph",
          text: "Even when groups follow the rules, research has repeatedly found that people brainstorming out loud produce fewer ideas than the same number of people working alone and pooling their ideas. Diehl & Stroebe (1987) traced most of the loss to production blocking: while one person talks, everyone else waits and forgets or drops ideas.",
        },
        {
          kind: "paragraph",
          text: "So the most reliable way to follow Osborn's rules is to write silently first and share in turns. Online tools make that structure easy to enforce.",
        },
      ],
    },
    {
      id: "online",
      heading: "How to run a remote brainstorm that keeps the rules",
      blocks: [
        {
          kind: "paragraph",
          text: "A sample 30-minute agenda using video calls and a shared sticky-note tool. Adjust the timings to your group and topic.",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Spend two minutes showing the four rules and saying that generating and judging will happen at different times.",
            "Put the topic on screen as a “How might we…?” question.",
            "For 8–10 minutes, everyone writes notes silently. Keep others' notes hidden while people write.",
            "Take turns reading your notes aloud. No comments or evaluation; listeners add build-on ideas as new notes.",
            "Spend five more minutes writing combined and improved ideas.",
            "Only then move to selection: vote without seeing others' votes, then discuss the results.",
          ],
        },
        {
          kind: "table",
          caption: "Remote techniques for each rule",
          head: ["Rule", "Remote technique"],
          rows: [
            [
              "Defer judgment",
              "Agree that chat and voice comments wait until selection; hide notes while writing",
            ],
            [
              "Welcome wild ideas",
              "Open with one or two minutes of deliberately absurd ideas",
            ],
            [
              "Go for quantity",
              "Set a target (five notes each) and use a timer",
            ],
            [
              "Combine and improve",
              "Give build-on ideas their own time box after sharing",
            ],
          ],
        },
      ],
    },
    {
      id: "poster",
      heading: "Brainstorming rules you can paste on the first slide",
      blocks: [
        {
          kind: "example",
          label: "Copy-ready wording",
          items: [
            {
              label: "1. Defer judgment",
              text: "We'll discuss what's good or bad after all ideas are out.",
            },
            {
              label: "2. Wild ideas welcome",
              text: "The more impossible it sounds, the more it helps someone else.",
            },
            {
              label: "3. Quantity first",
              text: "Aim for at least five notes each.",
            },
            {
              label: "4. Build on others",
              text: "Combining or tweaking someone's idea counts as a new idea.",
            },
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "What are the four rules of brainstorming?",
      answer:
        "Alex Osborn's four rules are: defer judgment, welcome wild ideas, go for quantity, and combine and improve on others' ideas. He set them out in Applied Imagination.",
    },
    {
      question: "Does “no criticism” mean we never evaluate ideas?",
      answer:
        "No. The rule applies only while generating ideas. After all ideas are out, the group compares and evaluates them. The point is to keep the two activities separate.",
    },
    {
      question:
        "How do you stop a few people from dominating a remote brainstorm?",
      answer:
        "Stop generating ideas out loud. Give everyone silent writing time with others' notes hidden, then share in turns. Ideas are captured before anyone can steer the group.",
    },
    {
      question: "Are there brainstorming rules beyond Osborn's four?",
      answer:
        "IDEO adds three facilitation rules—stay focused on the topic, one conversation at a time, and be visual—for seven in total. In remote sessions, time-boxing with a timer also helps.",
    },
  ],
  sources: [
    {
      label:
        "Osborn, A. F. Applied Imagination (1957 edition, Internet Archive)",
      url: "https://archive.org/details/appliedimaginati00osbo",
    },
    {
      label: "IDEO Design Kit — Brainstorm Rules",
      url: "https://www.designkit.org/methods/brainstorm-rules.html",
    },
    {
      label: "Diehl & Stroebe (1987) Productivity loss in brainstorming groups",
      url: "https://doi.org/10.1037/0022-3514.53.3.497",
    },
    {
      label:
        "Mullen, Johnson & Salas (1991) Productivity Loss in Brainstorming Groups: A Meta-Analytic Integration",
      url: "https://doi.org/10.1207/s15324834basp1201_1",
    },
  ],
  related: [
    "brainstorming",
    "how-might-we",
    "idea-voting",
    "online-brainstorming-tools",
    "lightning-decision-jam",
    "hackathon-idea",
    "brainstorming-participation",
  ],
};
