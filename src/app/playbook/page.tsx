import { PLAYBOOK } from "@/lib/playbook";

export default function PlaybookPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-brand-900">Reach playbook</h1>
      <p className="text-sm text-stone-600">Standing guidance for Facebook and WhatsApp. The agent uses this same text.</p>
      {PLAYBOOK.map((section) => (
        <section key={section.title} className="card">
          <h2 className="text-lg font-semibold">{section.title}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">
            {section.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
