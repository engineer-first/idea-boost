import type { Guide } from "./guide-types";

const GV_SPRINT = {
  label: "GV — The Design Sprint",
  url: "https://www.gv.com/sprint/",
};

export const designSprintGuideEn: Guide = {
  slug: "design-sprint",
  title: "Design Sprint: What It Is, 5-Day Process, Roles & Tips | Idea Boost",
  heading:
    "What is a design sprint? The 5-day process, roles, and a shorter version",
  description:
    "A design sprint tests an idea with a prototype and five users in five days. What happens each day, roles, prep, how it differs from design thinking, mistakes.",
  summary:
    "A design sprint is a five-day process for answering a big question with a prototype and real users before you commit to building. Jake Knapp started it at Google in 2010 and refined it at GV. Monday you set a goal and map the problem, Tuesday everyone sketches solutions, Wednesday you decide, Thursday you build a realistic prototype, and Friday you test it with five customers. If you cannot spare five days, you can compress the part up to choosing one idea (Monday to Wednesday) as long as you keep solo thinking time, frame a question before ideas, and vote before you discuss.",
  keywords: [
    "design sprint",
    "how to run a design sprint",
    "design sprint agenda",
  ],
  datePublished: "2026-11-28",
  dateModified: "2026-12-10",
  sections: [
    {
      id: "what",
      heading: "What is a design sprint?",
      blocks: [
        {
          kind: "paragraph",
          text: "A design sprint is a way to answer a big question in five days, before you invest in building. Jake Knapp started it at Google in 2010 and, from 2012, refined it at GV (Google Ventures) with many startups.",
        },
        {
          kind: "paragraph",
          text: "Its signature is alternating between working alone and deciding together, instead of open-ended discussion. Ending with real user reactions keeps the team from building on assumptions.",
        },
        {
          kind: "paragraph",
          text: "The process is written up in the 2016 book “Sprint: How to Solve Big Problems and Test New Ideas in Just Five Days” by Jake Knapp, John Zeratsky, and Braden Kowitz. GV lists Slack, Blue Bottle Coffee, and Savioke among the companies it ran sprints with.",
        },
      ],
    },
    {
      id: "merit",
      heading: "Benefits of a design sprint, and when to use one",
      blocks: [
        {
          kind: "list",
          items: [
            "Learn before you build: find out in a week whether an idea works, instead of after months of development.",
            "Reach a decision: the Decider makes the final call, so debates do not loop.",
            "Hear from everyone: people sketch alone and share anonymously, so the loudest voice does not win by default.",
            "Time-boxed: clear five days on the calendar and nothing else.",
          ],
        },
        {
          kind: "paragraph",
          text: "Sprints fit big, high-stakes problems, situations where you are short on time and need a direction fast, and teams stuck in disagreement. They are overkill for small, well-understood improvements you already know how to build.",
        },
      ],
    },
    {
      id: "compare",
      heading: "Design sprint vs. design thinking vs. agile sprint",
      blocks: [
        {
          kind: "table",
          caption: "How a design sprint compares with similar terms",
          head: [
            "Aspect",
            "Design sprint",
            "Design thinking",
            "Agile (Scrum) sprint",
          ],
          rows: [
            [
              "What it is",
              "A fixed five-day schedule from problem to tested prototype",
              "A mindset: understand users, define the problem, ideate, prototype, test",
              "A repeating development cycle where the team builds and reviews",
            ],
            [
              "Length",
              "Five days (shorter versions exist)",
              "Not fixed",
              "One to four weeks, repeated",
            ],
            [
              "What you have at the end",
              "A prototype and reactions from five customers",
              "Depends on the project",
              "A working increment of the product",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "A useful way to think about it: a design sprint packs the design thinking process into a five-day schedule. Teams often run one before agile development starts, to decide what is worth building.",
        },
      ],
    },
    {
      id: "team",
      heading: "Design sprint team size and roles",
      blocks: [
        {
          kind: "list",
          items: [
            "Seven people or fewer, from different backgrounds: people who know the problem and people who will build the solution.",
            "Decider: makes the final call when the team is split. Usually the team lead or the person responsible for the problem.",
            "Facilitator: manages time and keeps the conversation moving.",
            "Others with finance, customer, technical, and design knowledge keep the solution realistic. People who cannot join all five days can drop in for the Monday expert interviews.",
          ],
        },
      ],
    },
    {
      id: "prepare",
      heading: "Design sprint preparation checklist",
      blocks: [
        {
          kind: "list",
          items: [
            "Pick one big challenge and get the Decider to commit to the week.",
            "Block five days. The book's schedule runs 10 a.m. to 5 p.m. (9 a.m. on Friday).",
            "Start recruiting five target customers for Friday by Tuesday at the latest.",
            "Get sticky notes, thick markers, two whiteboards, dot stickers for voting, and a timer.",
            "Agree that laptops and phones stay out of the room, except on prototype day.",
          ],
        },
      ],
    },
    {
      id: "five-days",
      heading: "The 5-day design sprint agenda",
      blocks: [
        {
          kind: "table",
          caption: "The five days of a design sprint",
          head: ["Day", "What happens"],
          rows: [
            [
              "Monday",
              "Agree on a long-term goal and map the problem. Interview experts, capture “How might we” notes, and choose a target",
            ],
            [
              "Tuesday",
              "Review existing ideas for inspiration, then each person sketches a solution",
            ],
            [
              "Wednesday",
              "Critique the sketches, decide which to bet on, and turn it into a storyboard",
            ],
            ["Thursday", "Build a realistic-looking prototype in one day"],
            [
              "Friday",
              "Have five target customers try the prototype and watch their reactions",
            ],
          ],
        },
      ],
    },
    {
      id: "each-day",
      heading: "Design sprint process, day by day",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Monday (map): Agree on a long-term goal and turn your fears about reaching it into questions. Draw a simple map of the customer's journey in five to fifteen steps. In the afternoon, interview experts while everyone writes “How might we…?” notes; group and vote on them, and let the Decider pick a target on the map.",
            "Tuesday (sketch): Run lightning demos, where each person shows a useful example from another product in three minutes. Then everyone sketches alone in four steps: notes, ideas, Crazy 8s (eight ideas in eight minutes), and a detailed solution sketch. Sketches are anonymous and must explain themselves.",
            "Wednesday (decide): Hang the sketches like an art museum and add dot stickers to strong parts (a heat map). Critique each sketch in three minutes, take a straw poll, and let the Decider cast the supervote. Turn the winner into a storyboard of five to fifteen frames.",
            "Thursday (prototype): Build a realistic-looking prototype that follows the storyboard, just real enough for customers to react honestly. Do a trial run in the afternoon and write the interview script.",
            "Friday (test): Interview five customers one at a time while the rest of the team watches from another room and takes notes. After five interviews, big patterns emerge. Close by checking which sprint questions you answered and deciding the next step.",
          ],
        },
      ],
    },
    {
      id: "short",
      heading: "Running a shorter design sprint up to the decision",
      blocks: [
        {
          kind: "paragraph",
          text: "Student teams and hackathon teams rarely have five full days. One option is to take only the part before prototyping (Monday to Wednesday) and compress it into problem → question → ideas → vote. The hackathon guide covers timing for each stage.",
        },
        {
          kind: "table",
          caption: "Original agenda versus the short version",
          head: ["Original sprint", "Short version"],
          rows: [
            [
              "Monday: understand the goal and problem, write HMW notes, choose a target",
              "List problems and turn one into a “How might we…?” question",
            ],
            [
              "Tuesday: review existing ideas, sketch solutions individually",
              "Write ideas alone, then share and build on them",
            ],
            [
              "Wednesday: critique and decide what to bet on",
              "Vote without seeing others' votes, then discuss and choose one",
            ],
          ],
        },
      ],
    },
    {
      id: "keep",
      heading: "Three things to keep in any short sprint",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Protect solo thinking time. Brainstorming out loud pulls everyone toward the first idea spoken. At each stage, write in silence first, then share.",
            "Frame the question before ideas. Turning the problem into a “How might we…?” question gives everyone the same yardstick for comparing ideas.",
            "Vote before you discuss. Seeing others' votes sways people. Vote all at once, then use the result as input for the discussion.",
          ],
        },
      ],
    },
    {
      id: "mistakes",
      heading: "Common design sprint mistakes",
      blocks: [
        {
          kind: "table",
          caption: "Common mistakes and how to avoid them",
          head: ["Mistake", "How to avoid it"],
          rows: [
            [
              "The Decider leaves, and the decision is overturned later",
              "Name a delegate for any time the Decider is away, and agree in advance to stand by their call",
            ],
            [
              "The challenge is too small to justify five days",
              "Pick something high-stakes or contested. Small improvements only need a short sprint",
            ],
            [
              "Ideas come from open discussion, and the loudest person wins",
              "Sketch alone, post anonymously, and vote before you talk",
            ],
            [
              "The prototype is over-built and not ready by Friday",
              "Build only the screens and moments customers will see",
            ],
            [
              "No customers show up on Friday",
              "Start recruiting on Monday and confirm five people who match your target",
            ],
          ],
        },
      ],
    },
    {
      id: "after",
      heading: "What to do after the decision",
      blocks: [
        {
          kind: "paragraph",
          text: "A short sprint skips expert interviews, prototyping, and user testing. The idea you choose is a hypothesis: “this could solve the problem.” Before building in earnest, show paper screens or a quick prototype to a few people to check that it really helps. That gets you closer to the original Thursday and Friday.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "What is a design sprint?",
      answer:
        "A design sprint is a five-day process for answering a big question with a prototype and real users before you commit to building. Jake Knapp started it at Google in 2010 and refined it at GV. You map the problem on Monday, sketch on Tuesday, decide on Wednesday, prototype on Thursday, and test with five customers on Friday.",
    },
    {
      question: "Is a design sprint still useful if we cannot spend five days?",
      answer:
        "The full format with prototyping and testing takes five days, but the core principles of solo thinking, framing the question first, and voting before discussing work in much shorter sessions.",
    },
    {
      question: "Do we need a facilitator?",
      answer:
        "A classic design sprint has a facilitator lead the team. Without one, write each stage's task and time limit where everyone can see them. Idea Boost guides each step on screen with timers.",
    },
    {
      question: "Can we use a design sprint in class or at a hackathon?",
      answer:
        "Yes. It suits the moment at the start of a team project or hackathon when you decide what to build. If there is a theme, keep the problems you list inside it.",
    },
    {
      question: "How long is a design sprint, and how many people join?",
      answer:
        "The original format is five days, Monday to Friday, with seven people or fewer. Always include a Decider and a Facilitator, plus people who know the problem and people who will build the solution.",
    },
    {
      question:
        "What is the difference between design thinking and a design sprint?",
      answer:
        "Design thinking is a way of working: understand users, define the problem, generate ideas, prototype, and test. A design sprint turns that flow into a fixed five-day schedule that ends with a prototype and feedback from five customers.",
    },
    {
      question: "Can you run a design sprint remotely?",
      answer:
        "Yes. Use an online board for notes and sketches, and have everyone vote at the same time without seeing names. Attention fades faster on video calls, so consider shorter days spread over more of them, and take more breaks.",
    },
  ],
  sources: [
    GV_SPRINT,
    {
      label: "Character — The Design Sprint guide (by the authors of “Sprint”)",
      url: "https://www.character.vc/guide/design-sprint",
    },
    {
      label: "Google — Design Sprint Kit",
      url: "https://designsprintkit.withgoogle.com/",
    },
  ],
  howTo: { sectionId: "each-day", totalTime: "P5D" },
  related: [
    "design-sprint-one-day",
    "how-might-we",
    "crazy-8s",
    "idea-voting",
    "design-sprint-hackathon",
    "lightning-decision-jam",
    "design-sprint-ai",
  ],
};
