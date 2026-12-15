import type { Guide } from "./guide-types";

export const classroomBrainstormingGuideEn: Guide = {
  slug: "classroom-brainstorming",
  title: "Classroom Brainstorming Activity: Lesson Plans | Idea Boost",
  heading:
    "How to run a classroom brainstorming activity: teacher prep and lesson plans for 50 minutes, 90 minutes, a 3-week seminar, and a 3-hour workshop",
  description:
    "Run a classroom brainstorming activity every student joins: what to prepare, 50- and 90-minute lesson plans, seminar and workshop plans, and how to assess it.",
  summary:
    "To run a classroom brainstorming activity, the teacher prepares four things: (1) a topic phrased as a “How might we…?” question, (2) groups of four to six, (3) a schedule that separates silent writing from sharing, and (4) criteria for choosing, shown before students vote. In a 50-minute class, hand out the question and go straight to ideas and voting; in 90 minutes, go from problems to one group idea; in a seminar, split the work across three sessions. While groups work, the teacher keeps time and order and stays out of judging ideas.",
  keywords: [
    "classroom brainstorming activity",
    "brainstorming activities for students",
    "seminar brainstorming",
  ],
  datePublished: "2026-12-05",
  dateModified: "2026-12-10",
  howTo: { sectionId: "ninety-minutes", totalTime: "PT90M" },
  sections: [
    {
      id: "why",
      heading: "Why classroom brainstorming stalls",
      blocks: [
        {
          kind: "list",
          items: [
            "The topic is too broad: with “ideas to improve our town,” students don't know where to start.",
            "Ideas are shared out loud from the start: groups drift toward whoever speaks first or loudest, and quieter students go silent. Research also shows that brainstorming out loud lowers the number of ideas because people wait for their turn (Diehl & Stroebe, 1987).",
            "There is no agreed way to choose: the group picks whatever stands out when time runs out, and not everyone buys in.",
          ],
        },
        {
          kind: "paragraph",
          text: "All three are preventable if the teacher prepares the question, the timeboxes, and the way to decide before class. The rest of this page covers that preparation and sample lesson plans.",
        },
      ],
    },
    {
      id: "prepare",
      heading: "What the teacher prepares",
      blocks: [
        {
          kind: "table",
          caption: "Preparation checklist",
          head: ["Item", "What to do"],
          rows: [
            [
              "Question",
              "Rewrite the topic as “How might we help [who] to [do what]?” The shorter the class, the more specific the question",
            ],
            [
              "Groups",
              "Four to six students. Larger groups take longer to share; smaller ones produce a narrower range of ideas",
            ],
            [
              "Materials",
              "In class: sticky notes, markers, and poster paper. Online: a tool where students can share sticky notes, and its invite link",
            ],
            [
              "Ground rules",
              "Show “write silently first,” “no criticism,” and “one idea per note” on a slide or the board before starting",
            ],
            [
              "Schedule",
              "Separate writing, sharing, and choosing, and use a timer. Overruns come out of the final presentations",
            ],
            [
              "Criteria",
              "Before students vote, show what makes an idea good here, such as value to the person with the problem and whether the group can make it",
            ],
            [
              "Assessment",
              "Grade the question, the reasons for the choice, and the next step to test—not the idea itself—so luck doesn't decide the grade",
            ],
          ],
        },
      ],
    },
    {
      id: "fifty-minutes",
      heading: "A 50-minute lesson plan",
      blocks: [
        {
          kind: "paragraph",
          text: "For middle and high school classes or short lectures. There's no time to build a question from problems, so the teacher hands one out and the class focuses on generating and choosing ideas.",
        },
        {
          kind: "table",
          caption: "50-minute lesson plan",
          head: ["Minutes", "Students", "Teacher"],
          rows: [
            [
              "0–5",
              "Hear the question and the rules",
              "Present the question and the rules: write silently, no criticism, one idea per note",
            ],
            [
              "5–15",
              "Silently write at least five ideas each on sticky notes",
              "Run the timer and remind groups that start talking that this is writing time",
            ],
            [
              "15–30",
              "Take turns reading notes aloud and posting them, then add ideas that build on others",
              "Suggest about two minutes per student so no one dominates",
            ],
            [
              "30–40",
              "Cast three votes each without seeing others' votes, then discuss the results and pick one",
              "Remind them of the criteria",
            ],
            [
              "40–50",
              "Each group presents its idea and why they chose it in one minute",
              "Comment on the reasons, not on whether the idea is good",
            ],
          ],
        },
      ],
    },
    {
      id: "ninety-minutes",
      heading: "A 90-minute class or workshop plan",
      blocks: [
        {
          kind: "paragraph",
          text: "For a university class or a training session: groups go from problems to one idea. Every stage repeats the same rhythm—write silently, share in turns, choose.",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Explain the theme and the rules (5 min).",
            "Each student silently writes problems they see within the theme (10 min).",
            "Share in turns, cluster similar notes, and vote to pick one problem (20 min).",
            "Rewrite that problem as “How might we…?” questions and vote to pick one (15 min).",
            "Each student silently writes ideas that answer the question, then shares in turns (20 min).",
            "Vote without seeing others' votes, then discuss the results and pick one idea (10 min).",
            "Each group presents its question, its idea, and why they chose it (10 min).",
          ],
        },
      ],
    },
    {
      id: "seminar",
      heading: "Spreading it across three seminar sessions",
      blocks: [
        {
          kind: "paragraph",
          text: "For seminar projects or finding a capstone topic, give problems, questions, and ideas one session each. Students can research and talk to people between sessions.",
        },
        {
          kind: "table",
          caption: "Three-session seminar plan",
          head: ["Session", "In class", "Before the next session"],
          rows: [
            [
              "1",
              "List problems within the theme and narrow to one per group",
              "Talk to at least one person who has that problem",
            ],
            [
              "2",
              "Share what you heard, rewrite the problem as “How might we…?” questions, and pick one",
              "Look up similar projects and existing services",
            ],
            [
              "3",
              "Generate ideas, compare them against criteria, and pick one",
              "Decide how to test the shakiest assumption behind the idea",
            ],
          ],
        },
      ],
    },
    {
      id: "workshop",
      heading: "A 3-hour corporate training plan",
      blocks: [
        {
          kind: "paragraph",
          text: "In onboarding or cross-team training, many people meet for the first time. Running the write–share–choose cycle once on a light practice topic makes the main session go much more smoothly.",
        },
        {
          kind: "table",
          caption: "3-hour workshop plan",
          head: ["Time", "Activity"],
          rows: [
            ["0:00–0:15", "Goals, process, and quick introductions in groups"],
            ["0:15–0:35", "Practice topic: write, share, and vote once"],
            ["0:35–1:15", "Main theme: list problems and narrow to one"],
            ["1:15–1:25", "Break"],
            ["1:25–1:50", "Rewrite the problem as questions and pick one"],
            ["1:50–2:30", "Generate ideas, compare, and pick one"],
            ["2:30–3:00", "Group presentations and next steps to test"],
          ],
        },
      ],
    },
    {
      id: "facilitation",
      heading: "What the teacher does during the activity",
      blocks: [
        {
          kind: "list",
          items: [
            "Protect the silent writing time, even for groups that start talking.",
            "Don't judge ideas mid-activity. One comment from the teacher pulls the whole group toward that idea.",
            "When a group stalls, rephrase the question: “What if you did the opposite?” “What if it were for someone else?”",
            "When votes split, send the group back to the criteria.",
            "Keep the clock yourself. If you extend, extend for every group and say by how much.",
          ],
        },
      ],
    },
    {
      id: "idea-boost",
      heading: "Running it in Idea Boost",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is a web app where each group goes from problems to a question to one idea. One student per group creates a room and shares the invite code or link with their group; you can also post the link in your learning management system or class page. It runs in the browser, and students without a Google account can join as guests by entering just a name.",
        },
        {
          kind: "paragraph",
          text: "Sticky notes stay private until each student shares, and votes are cast without seeing anyone else's, so groups are less likely to follow the loudest voice. On-screen guides and timers walk every group through each step in the same order, and step times can be changed in the waiting room before starting, so the teacher doesn't have to explain each step. Idea Boost is currently free.",
        },
        {
          kind: "list",
          items: [
            "While a teacher has a room open, they count as a participant, and the voting step does not move on by itself until everyone—including the teacher—has voted (anyone in the group can still press Next step). Walking around and looking at each group's screen works better.",
            "Room contents are deleted if nobody connects for 24 hours. For a multi-session seminar, finish each room within one session.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "How do you run a brainstorming activity in class?",
      answer:
        "Prepare the topic as a “How might we…?” question, split students into groups of four to six, and separate silent writing time from sharing. Show the criteria for choosing before students vote. In 50 minutes, hand out the question and go straight to ideas and voting; in 90 minutes, go from problems to one group idea.",
    },
    {
      question: "How many students should be in each brainstorming group?",
      answer:
        "Four to six. Larger groups take longer to share and some students stop contributing; smaller groups produce a narrower range of ideas.",
    },
    {
      question: "Can you run a brainstorming activity in a 50-minute class?",
      answer:
        "Yes. Skip building a question from problems: hand out a prepared question, then have students write silently, share in groups, vote, and present.",
    },
    {
      question: "How should I assess a brainstorming activity?",
      answer:
        "Grading only the final idea rewards luck. Ask each group to write down its question, why it chose its idea, and what it would test next, and assess the process from that.",
    },
    {
      question: "Does this work for online or hybrid classes?",
      answer:
        "Yes. Use a tool where students can share sticky notes and keep silent writing separate from sharing. In Idea Boost, students without a Google account can join as guests with just a name.",
    },
  ],
  sources: [
    {
      label: "Diehl & Stroebe (1987) Productivity loss in brainstorming groups",
      url: "https://doi.org/10.1037/0022-3514.53.3.497",
    },
    {
      label: "IDEO Design Kit — How Might We",
      url: "https://www.designkit.org/methods/how-might-we.html",
    },
    {
      label: "IDEO Design Kit — Brainstorm Rules",
      url: "https://www.designkit.org/methods/brainstorm-rules.html",
    },
  ],
  related: [
    "idea-theme-examples",
    "brainstorming",
    "how-might-we",
    "idea-voting",
    "online-icebreaker",
  ],
};
