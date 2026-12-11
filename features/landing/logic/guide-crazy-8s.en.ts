import type { Guide } from "./guide-types";

export const crazy8sGuideEn: Guide = {
  slug: "crazy-8s",
  title: "Crazy 8s: How to Run the 8-Minute Sketching Exercise | Idea Boost",
  heading:
    "How to run Crazy 8s: eight ideas in eight minutes, in person or remote",
  description:
    "How to run Crazy 8s: fold paper into eight frames, sketch one idea per minute, then share and vote. Plus its place in a design sprint and remote options.",
  summary:
    "Crazy 8s (the design sprint exercise, not the card game) is a fast sketching exercise: fold a sheet of paper into eight frames and sketch one idea per frame, one minute each, for eight minutes. The steps are: (1) fold the paper three times to make eight panels, (2) set a timer for eight minutes, (3) move to the next frame every minute, and (4) share your sheet when time is up. In the GV design sprint it is the third step of Tuesday's sketching. Remote teams can sketch on paper and share photos, or use eight frames on an online whiteboard.",
  keywords: ["crazy 8s", "crazy eights exercise", "crazy 8s template"],
  datePublished: "2026-12-03",
  dateModified: "2026-12-11",
  howTo: { sectionId: "steps", totalTime: "PT20M" },
  sections: [
    {
      id: "what",
      heading: "What is Crazy 8s?",
      blocks: [
        {
          kind: "paragraph",
          text: "Crazy 8s is part of the design sprint popularized by Jake Knapp and John Zeratsky of GV (formerly Google Ventures) in the book Sprint. The tight time limit pushes people past their first idea before they have time to overthink.",
        },
        {
          kind: "paragraph",
          text: "Sketches are rough—enough to show a layout or a moment of use. Drawing skill does not matter.",
        },
        {
          kind: "table",
          caption: "What goes in the eight frames: two schools",
          head: ["Source", "What to sketch"],
          rows: [
            [
              "GV (Knapp and Zeratsky)",
              "Eight variations of one of your best ideas so far",
            ],
            [
              "Google Design Sprint Kit",
              "Eight distinct ideas—not variations or steps of one idea",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "Pick based on your goal: variations to deepen a promising idea, distinct ideas to widen the range. Tell everyone which version you are running before you start.",
        },
      ],
    },
    {
      id: "prepare",
      heading: "What you need",
      blocks: [
        {
          kind: "list",
          items: [
            "One sheet of A4 or letter paper per person (printer paper is fine)",
            "Thick markers, so nobody draws in too much detail",
            "A timer, ideally one that can chime every minute",
            "A prompt, ideally phrased as a “How might we…?” question",
          ],
        },
      ],
    },
    {
      id: "steps",
      heading: "How to run Crazy 8s in 4 steps",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Fold the paper in half three times and unfold it to get eight frames.",
            "Agree on the prompt and set the timer for eight minutes.",
            "Sketch silently, one frame per minute. When the minute is up, move on even if you are not done.",
            "When time is up, each person shows their sheet and explains each frame in a sentence (1–2 minutes each).",
          ],
        },
        {
          kind: "paragraph",
          text: "Most people stall after four or five frames—that is where the exercise starts working. Fill gaps by twisting an earlier idea: change the user, flip it, or take it to an extreme.",
        },
      ],
    },
    {
      id: "in-sprint",
      heading: "Where Crazy 8s fits in a design sprint",
      blocks: [
        {
          kind: "paragraph",
          text: "In the GV design sprint, Tuesday afternoon is a four-step sketch. Crazy 8s is step three.",
        },
        {
          kind: "table",
          caption: "The four-step sketch on day two",
          head: ["Step", "Time", "What happens"],
          rows: [
            [
              "Notes",
              "20 min",
              "Review what you learned and write down key points",
            ],
            ["Ideas", "20 min", "Jot down rough ideas"],
            ["Crazy 8s", "8 min", "Rapidly sketch variations in eight frames"],
            [
              "Solution sketch",
              "30–90 min",
              "Draw your best idea as a three-panel storyboard",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "Outside a sprint, you can run Crazy 8s right after agreeing on a prompt and go straight to sharing and voting.",
        },
      ],
    },
    {
      id: "remote",
      heading: "How to run Crazy 8s remotely",
      blocks: [
        {
          kind: "table",
          caption: "Remote Crazy 8s options",
          head: ["Option", "How it works", "Best for"],
          rows: [
            [
              "Paper plus photos",
              "Everyone sketches on paper, then snaps a photo and posts it to the shared board or chat",
              "The easiest option; most people sketch faster by hand",
            ],
            [
              "Eight frames on a whiteboard",
              "Set up eight empty frames per person on an online whiteboard",
              "When you want to vote on the sketches in the same place",
            ],
            [
              "Text-only Crazy 8s",
              "Write one short idea per minute on eight sticky notes",
              "Service or event ideas rather than screen designs",
            ],
          ],
        },
        {
          kind: "list",
          items: [
            "Show a timer on everyone's screen and have the facilitator call out each minute.",
            "Keep sheets private until sharing.",
            "During sharing, put one sheet on screen at a time. Questions are fine; save critique for later.",
          ],
        },
      ],
    },
    {
      id: "no-paper",
      heading: "No paper? Alternatives",
      blocks: [
        {
          kind: "list",
          items: [
            "Draw lines across a notebook spread to make eight boxes",
            "Line up eight sticky notes and treat each as a frame",
            "Split a tablet sketching canvas into eight frames",
            "Type “1.” to “8.” in a phone note and fill them in with words",
          ],
        },
      ],
    },
    {
      id: "after",
      heading: "After Crazy 8s: choosing ideas",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Put everyone's sheets side by side on the wall or board.",
            "Look silently and vote on the frames you like with dots, without seeing others' votes.",
            "Discuss what makes the top-voted frames promising.",
            "Develop the chosen idea into a more detailed sketch, such as a three-panel solution sketch.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "What is Crazy 8s and how do you do it?",
      answer:
        "Crazy 8s is a fast sketching exercise: fold a sheet of paper into eight frames and sketch one idea per frame, one minute each, for eight minutes. Fold the paper three times, set an eight-minute timer, move to the next frame every minute, and share your sheet when time is up. In the GV design sprint, it is part of Tuesday's sketching.",
    },
    {
      question: "Do I need to be good at drawing for Crazy 8s?",
      answer:
        "No. Boxes, arrows, and a few words are enough. For service or event ideas, a text-only version with eight short notes works too.",
    },
    {
      question: "Isn't eight minutes too short?",
      answer:
        "That is the point. One minute per frame leaves no time to overthink, so you get past your first idea. With first-timers, a quick practice round on a silly prompt helps.",
    },
    {
      question:
        "Should the eight frames be different ideas or variations of one?",
      answer:
        "GV's version sketches eight variations of your best idea; Google's Design Sprint Kit asks for eight distinct ideas. Choose based on whether you want depth or range, and tell the group before starting.",
    },
    {
      question: "How many people can do Crazy 8s at once?",
      answer:
        "Any number. Everyone sketches at the same time, so sketching always takes eight minutes; plan for 1–2 minutes of sharing per person.",
    },
  ],
  sources: [
    {
      label:
        "Jake Knapp, John Zeratsky — Design Sprint: How to solve big problems and test new ideas in just five days (Character)",
      url: "https://www.character.vc/guide/design-sprint",
    },
    { label: "GV — The Design Sprint", url: "https://www.gv.com/sprint/" },
    {
      label: "Google Design Sprint Kit — Crazy 8's",
      url: "https://designsprintkit.withgoogle.com/methodology/phase3-sketch/crazy-8s",
    },
  ],
  related: [
    "design-sprint-one-day",
    "design-sprint",
    "how-might-we",
    "idea-voting",
    "brainstorming",
  ],
};
