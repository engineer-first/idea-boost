import type { Guide } from "./guide-types";

export const kjMethodOnlineGuideEn: Guide = {
  slug: "kj-method-online",
  title: "Affinity Mapping Online: The KJ Method Step by Step | Idea Boost",
  heading:
    "How to do affinity mapping online: the KJ method step by step for remote teams",
  description:
    "How to do affinity mapping online with the KJ method: write notes, cluster silently, name groups with a sentence, map relationships, and avoid pitfalls.",
  summary:
    "Affinity mapping (affinity diagramming) groups scattered notes by similarity so patterns emerge from the bottom up. It traces back to the KJ method, created by Japanese anthropologist Jiro Kawakita. To run it online: (1) write one fact or idea per sticky note, (2) read all notes and silently move related ones together, (3) give each group a name that states what the notes say, and (4) connect the groups with arrows and write down what you learned—all on a shared online whiteboard.",
  keywords: ["affinity mapping online", "affinity diagram", "KJ method"],
  datePublished: "2026-12-03",
  dateModified: "2026-12-10",
  howTo: { sectionId: "steps", totalTime: "PT1H" },
  sections: [
    {
      id: "what",
      heading: "What is affinity mapping (the KJ method)?",
      blocks: [
        {
          kind: "paragraph",
          text: "Jiro Kawakita developed the KJ method—named after his initials—to make sense of large amounts of field notes. His 1967 book Hasso-ho (Chuko Shinsho, in Japanese) made it widely known in Japan.",
        },
        {
          kind: "paragraph",
          text: "Instead of sorting notes into categories you chose in advance, you group notes that feel close and let categories emerge. UX teams call the same practice affinity diagramming and use it to synthesize research findings and ideas.",
        },
        {
          kind: "table",
          caption: "When affinity mapping helps",
          head: ["Good fit", "Poor fit"],
          rows: [
            [
              "Synthesizing interview notes or open-ended survey answers",
              "Questions answered by numbers or simple counting",
            ],
            [
              "Making sense of a big pile of brainstorm ideas",
              "Only about ten notes—just read them side by side",
            ],
            [
              "Finding root causes behind a team's problems",
              "Categories are already fixed and you only need to sort",
            ],
          ],
        },
      ],
    },
    {
      id: "prepare",
      heading: "What you need online",
      blocks: [
        {
          kind: "list",
          items: [
            "A video call",
            "An online whiteboard where everyone can move sticky notes, change colors, and draw arrows",
            "A one-sentence topic, such as “why new members stop coming” or “open-ended survey answers”",
            "A facilitator who manages time and steps rather than moving notes",
          ],
        },
      ],
    },
    {
      id: "steps",
      heading: "How to run affinity mapping online, step by step",
      blocks: [
        {
          kind: "paragraph",
          text: "About 60 minutes for four to six people and 50–100 notes.",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Write notes (10–15 min): one fact or opinion per note, as a short sentence rather than a single word.",
            "Read everything (5 min): scatter all notes on the left of the board and read them silently.",
            "Cluster silently (15–20 min): without talking, drag notes that feel related into groups on the right. Leave misfits alone rather than forcing them in.",
            "Name the groups (10 min): read each group and write a sentence that states what its notes say. Avoid labels like “communication” or “other.”",
            "Map relationships (10 min): connect groups with arrows or lines—cause and effect, conflict, similarity—into one diagram.",
            "Write it up (5 min): summarize what you learned in three to five sentences and decide the next step.",
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "Naming groups: weak vs. strong labels",
      blocks: [
        {
          kind: "paragraph",
          text: "Naming is where the thinking happens. A good name tells you what is inside without reading the notes, which makes relationships easier to see later.",
        },
        {
          kind: "table",
          caption: "Weak and strong affinity group names",
          head: ["Weak (a box label)", "Strong (states the insight)"],
          rows: [
            [
              "Communication",
              "New members have no easy way to start talking to seniors",
            ],
            [
              "Time",
              "Meeting days clash with classes and jobs for weeks in a row",
            ],
            [
              "Atmosphere",
              "At the first practice, newcomers feel behind those who already know the basics",
            ],
            ["Other", "(Leave misfits as single notes instead)"],
          ],
        },
      ],
    },
    {
      id: "online-tips",
      heading: "Remote affinity mapping pitfalls and fixes",
      blocks: [
        {
          kind: "table",
          caption: "Common remote problems and fixes",
          head: ["Problem", "Fix"],
          rows: [
            [
              "Several people drag notes at once and the board turns chaotic",
              "Take turns, or give each person an area of the board",
            ],
            [
              "Screens are too small to see the whole board",
              "Keep notes short with large text; the facilitator shares a zoomed-out view",
            ],
            [
              "Talking while clustering lets the loudest person decide",
              "Cluster in silence; talk only when naming groups",
            ],
            [
              "Someone creates categories like “people, time, money” first",
              "Group by closeness only; categories should emerge as names",
            ],
            [
              "The session ends with a pretty board and no next step",
              "Always reserve time to write a summary and pick one action",
            ],
          ],
        },
      ],
    },
    {
      id: "after",
      heading: "From affinity map to ideas",
      blocks: [
        {
          kind: "paragraph",
          text: "Rewrite group names as “How might we…?” questions to move straight into ideation. “New members have no easy way to start talking to seniors” becomes “How might we help new members start conversations with seniors?” Then have everyone write ideas silently and vote without seeing others' votes.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "How do you do affinity mapping online?",
      answer:
        "On a shared online whiteboard: (1) write one fact or idea per sticky note, (2) read all the notes and silently move related ones together, (3) give each group a name that states what its notes say, and (4) connect the groups with arrows and write down what you learned.",
    },
    {
      question: "Is the KJ method the same as an affinity diagram?",
      answer:
        "They share the same core idea. The KJ method is Jiro Kawakita's original process; affinity diagram is the common English name for grouping notes by similarity.",
    },
    {
      question: "How many people should do affinity mapping together?",
      answer:
        "You can do it alone, but a team brings different perspectives. Online, four to six people keeps the board from getting crowded; split larger groups across several boards.",
    },
    {
      question: "What do you do with notes that fit nowhere?",
      answer:
        "Leave them as single notes. In the KJ method they are called “lone monkeys” (hanare-zaru); they may join a larger group later or stand as a distinct view.",
    },
    {
      question: "How is affinity mapping different from brainstorming?",
      answer:
        "Brainstorming generates ideas; affinity mapping organizes information or ideas to find meaning. Teams often brainstorm first and then use affinity mapping to make sense of the results.",
    },
  ],
  sources: [
    {
      label:
        "Nielsen Norman Group — Affinity Diagramming for Collaboratively Sorting UX Findings and Design Ideas",
      url: "https://www.nngroup.com/articles/affinity-diagram/",
    },
    {
      label:
        "National Diet Library — Jiro Kawakita, Hasso-ho (Chuko Shinsho, 1967; Japanese)",
      url: "https://ndlsearch.ndl.go.jp/en/books/R100000039-I2985385",
    },
  ],
  related: [
    "brainstorming",
    "how-might-we",
    "brainstorming-rules",
    "idea-voting",
    "how-might-we-examples",
  ],
};
