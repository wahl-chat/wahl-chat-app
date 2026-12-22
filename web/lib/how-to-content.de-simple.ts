import { MAX_SELECTABLE_PARTIES } from '@/lib/constants';
import type { HowToContent } from '@/lib/how-to-content';

const PARTY_SPECIFIC_QUESTIONS = [
  'Was sagt die SPD zum Klimaschutz?',
  'Was denkt die AfD über die Schuldenbremse?',
  'Wie will die CDU/CSU weniger Bürokratie erreichen?',
  'Was wollen die Grünen für mehr Digitalisierung tun?',
  'Wie wollen die FDP und die Linke die Arbeitszeit neu regeln?',
  'Wie wollen Volt und die FDP die Zusammenarbeit in Europa verbessern?',
];

const COMPARE_QUESTIONS = [
  'Wie unterscheiden sich die Parteien beim Kampf gegen den Klimawandel?',
  'Was ist der Unterschied zwischen CDU/CSU und SPD bei der Schuldenbremse?',
  'Vergleiche: Was sagen die FDP und die AfD zur Migration?',
];

const GENERAL_QUESTIONS = [
  'Wie beantrage ich Briefwahl?',
  'Wer macht wahl.chat?',
  'Wie funktioniert die Briefwahl?',
];

export const HOW_TO_DE_SIMPLE: HowToContent = {
  feedIntro: {
    title: 'Der Parlaments-Feed',
    paragraphs: [
      'Auf der Startseite fasst wahl.chat jeden Sitzungstag für dich zusammen. Ein Sitzungstag ist ein Tag, an dem das Parlament zusammenkommt. Du siehst: Worüber haben die Politikerinnen und Politiker gesprochen? Und wie haben die Fraktionen abgestimmt? Eine Fraktion ist die Gruppe von einer Partei im Parlament. Wir nutzen dafür die Plenarprotokolle. Das sind die genauen Mitschriften von den Sitzungen. Wir nutzen auch die Videos von den Sitzungen. Und wir nutzen die Ergebnisse von den namentlichen Abstimmungen. Bei diesen Abstimmungen steht fest, wie jede einzelne Person abgestimmt hat.',
      'Die Zusammenfassungen schreibt eine KI. KI heißt Künstliche Intelligenz. Das ist ein Computer-Programm, das Texte schreiben kann. Die KI schreibt nur, was in diesen Quellen steht. Sie macht das für jedes Thema von der Sitzung einzeln. Wir nennen jede Fraktion, die bei einer Debatte gesprochen hat. Eine Debatte ist ein Streit-Gespräch über ein Thema. Für jede Fraktion gibt es einen Satz zu ihrer Meinung. Bevor wir diesen Satz zeigen, prüfen wir ihn noch einmal mit den Reden von dieser Fraktion. Passt der Satz nicht zu den Reden, zeigen wir nur die Links zu ihren Reden. Zitate zeigen wir nur, wenn sie Wort für Wort im Protokoll stehen.',
    ],
    list: [
      'Oben wählst du die Themen, die dich interessieren. Im Moment zeigt der Feed nur den Bundestag. Der Bundestag ist das Parlament für ganz Deutschland. Die Landtage kommen später dazu. Ein Landtag ist das Parlament von einem Bundesland.',
      'Mit „Mehr anzeigen“ öffnest du eine kurze Zusammenfassung. Dort stehen die wichtigsten Punkte. Dort steht auch, wer was gesagt hat. Und du findest die Quelle im Plenarprotokoll.',
      'Im Eingabefeld kannst du direkt Fragen zur Debatte oder zur Abstimmung stellen.',
      'Bei „Ist das interessant für dich?“ drückst du auf den Daumen. So sagst du uns, was dich interessiert. Dann können wir deinen Feed besser für dich sortieren.',
    ],
    link: 'Zum Parlaments-Feed',
  },

  chatIntro: {
    title: 'Der Chat',
    paragraphs: [
      'Im Chat kannst du fragen, was im Bundestag passiert. Zum Beispiel zu Debatten, zu Abstimmungen und zu den Meinungen von den Fraktionen. wahl.chat sucht dafür in Reden, in namentlichen Abstimmungen und in Wahlprogrammen. Ein Wahlprogramm ist ein Text von einer Partei. Darin steht, was die Partei nach der Wahl machen will. Wenn nötig, sucht wahl.chat auch nach aktuellen Berichten im Internet. Zu jeder Aussage zeigt wahl.chat die Quelle. Eine Quelle zeigt, woher eine Information kommt.',
      'Neue Quellen sind wichtiger als alte Quellen. Bei älteren Aussagen nennt der Chat das Datum. Der Chat trennt diese älteren Aussagen von den Gründen, die in der Debatte zu einer Abstimmung genannt wurden.',
    ],
    list: [
      'Mit dem Plus-Knopf am Eingabefeld wählst du Parteien aus. Der Chat geht dann in jeder Antwort auf diese Parteien ein. Das bleibt so, bis du die Parteien wieder entfernst.',
      'Du kannst auch ein Thema aus dem Feed wählen. Das geht mit dem Plus-Knopf oder direkt auf der Startseite vom Chat. Deine Fragen gehören dann zu dieser Debatte oder Abstimmung.',
      'Im Feed gibt es unter jeder Debatte und jeder Abstimmung ein Eingabefeld. Damit kommst du direkt in einen Chat zu diesem Thema.',
      'Du willst etwas über eine bestimmte Wahl wissen? Dann gehe auf „Wahlen“. Dort kommst du in den Chat zu dieser Wahl.',
    ],
    link: 'Zum Chat',
  },

  introText: {
    title: 'Chat zu einer Wahl',
    main: 'wahl.chat ist ein Werkzeug mit KI. KI heißt Künstliche Intelligenz. Das ist ein Computer-Programm, das Texte schreiben kann. Mit wahl.chat kannst du dich über die Parteien informieren. Du erfährst, was die Parteien denken und was sie vorhaben. Du kannst der KI Fragen zu vielen Themen aus der Politik stellen. Die KI antwortet neutral. Neutral heißt: Sie sagt nicht, was gut oder schlecht ist. Die Antworten kommen aus den Wahlprogrammen und aus anderen Texten von den Parteien.',
    sources:
      'Zu jeder Antwort zeigen wir die Quellen. Die Antworten nutzen nur Texte, die zur ausgewählten Wahl passen.',
  },

  processSteps: [
    'Du stellst eine Frage.',
    'wahl.chat sucht in passenden Texten nach Informationen. Zum Beispiel in Wahlprogrammen und Grundsatzprogrammen. Ein Grundsatzprogramm beschreibt die wichtigsten Ziele von einer Partei.',
    'Aus diesen Informationen schreibt wahl.chat eine Antwort. Die Antwort ist leicht zu verstehen und zeigt ihre Quellen.',
    'Unter der Antwort ist ein Knopf. Klickst du darauf, ordnet wahl.chat die Meinung von der Partei ein.',
    'Manchmal wissen wir, wie die Partei früher abgestimmt hat. Dann kannst du die Antwort mit passenden Gesetzen vergleichen, über die abgestimmt wurde.',
  ],

  labels: {
    processHeading: 'So einfach geht es:',
    originHeading: 'Wie ist wahl.chat entstanden?',
    wahlOMatListLeadIn: 'Bei wahl.chat kannst du:',
    sourcesLinkText: 'Quellen',
    electionsLinkText: 'Zu den Wahlen',
    plusButton: { phrase: 'Plus-Knopf', iconSuffix: '-Knopf' },
    pdfTitle: 'wahl.chat - Anleitung in Einfacher Sprache',
    pdfFileName: 'wahl-chat-anleitung-einfach.pdf',
  },

  accordionContent: [
    {
      id: 'feed-heat',
      title: 'Was zeigen die Flammen im Feed?',
      content: {
        intro:
          'Neben einer Debatte siehst du Flammen. Die Flammen zeigen, wie oft andere die Rednerinnen und Redner unterbrochen haben. Wir vergleichen das mit den anderen Debatten vom selben Tag. So entstehen die Flammen:',
        orderedList: [
          'Zählen im Protokoll: Im Plenarprotokoll steht, wenn jemand dazwischen ruft, widerspricht, lacht oder unruhig wird. Wir zählen das für jede Debatte. Dann teilen wir die Zahl durch die Länge von der Debatte in Minuten. Klatschen zählen wir nicht mit.',
          'Vergleich am selben Tag: Wir vergleichen nur die Debatten von einem Tag miteinander. Es gibt keine festen Grenzen. Die Debatte mit den meisten Unterbrechungen pro Minute bekommt 5 Flammen. Die Debatte mit den wenigsten bekommt 1 Flamme. Alle anderen Debatten liegen dazwischen.',
          'Hot Topic: Das ist Englisch und heißt „heißes Thema“. Ganz oben steht die Debatte mit den meisten Unterbrechungen pro Minute.',
        ],
        outro:
          'Die Flammen sagen nicht, wie wichtig ein Thema ist. Sie zeigen nur, wie heftig im Parlament gestritten wurde.',
      },
    },
    {
      id: 'questions',
      title: 'Welche Fragen kann ich stellen?',
      content: {
        intro:
          'Du kannst alle Fragen stellen, die du zu den Meinungen von den Parteien hast. Du willst mehrere Parteien vergleichen? Dann füge sie zum Chat hinzu. Oder nenne die Parteien einfach in deiner Frage. Du kannst auch allgemeine Fragen stellen. Zum Beispiel, wie eine Wahl abläuft.',
        sections: [
          {
            subtitle: 'Beispiele für Fragen zu einer Partei:',
            list: PARTY_SPECIFIC_QUESTIONS,
          },
          {
            subtitle: 'Beispiele für Fragen, die Parteien vergleichen:',
            list: COMPARE_QUESTIONS,
          },
          {
            subtitle: 'Beispiele für allgemeine Fragen:',
            list: GENERAL_QUESTIONS,
          },
        ],
      },
    },
    {
      id: 'elections-supported',
      title: 'Zu welchen Wahlen gibt es Informationen?',
      content: {
        intro:
          'Unter „Wahlen“ siehst du, zu welchen Wahlen es gerade Informationen bei wahl.chat gibt.',
        outro:
          'Fragen zum Bundestag beantwortet der Chat auch ohne eine bestimmte Wahl.',
      },
    },
    {
      id: 'number-parties',
      title: 'Mit wie vielen Parteien kann ich chatten?',
      content: {
        paragraphs: [
          `Du kannst den Chat mit bis zu ${MAX_SELECTABLE_PARTIES} Parteien gleichzeitig beginnen. Während du chattest, kannst du auch nach weiteren Parteien fragen.`,
          'Über dem Textfeld ist ein Plus-Knopf. Damit fügst du weitere Parteien zum Chat hinzu. Du kannst Parteien dort auch wieder entfernen.',
        ],
      },
    },
    {
      id: 'position',
      title: 'Meinung einordnen',
      content: {
        paragraphs: [
          'Unter einer Nachricht ist dieser Knopf. Klickst du darauf, ordnet wahl.chat die Meinung aus der Nachricht ein. wahl.chat achtet dabei auf 3 Fragen: Kann man den Plan umsetzen? Was passiert bald danach? Und was passiert nach langer Zeit?',
          'Dafür nutzen wir aktuelle Informationen und Quellen aus dem Internet. Diese bekommen wir von dem Dienst Perplexity.ai.',
        ],
      },
    },
    {
      id: 'voting-behavior-analyze',
      title: 'Abstimmungen ansehen',
      content: {
        paragraphs: [
          'Mit diesem Knopf vergleichst du die Antwort von einer Partei mit ihren Abstimmungen im Bundestag. Bei einer Abstimmung entscheidet das Parlament mit Ja oder Nein über einen Vorschlag. Klickst du auf "Abstimmungen anzeigen", siehst du mehr dazu. Du siehst die passenden Abstimmungen genau und als Bild. So erkennst du: Macht die Partei im Parlament das, was in ihrem Programm steht?',
        ],
      },
    },
    {
      id: 'data',
      title: 'Welche Daten nutzt wahl.chat?',
      content: {
        intro:
          'Die Antworten sollen gut und mit Quellen belegt sein. Darum nutzt wahl.chat viele verschiedene Quellen:',
        orderedList: [
          'Texte von den Parteien: Wir nutzen Grundsatzprogramme, Wahlprogramme und andere Texte von den Parteien. So bekommen wir ein vollständiges Bild davon, was die Parteien wollen.',
          'Plenarprotokolle: Das sind die genauen Mitschriften von den Sitzungen im Bundestag. Daraus wissen wir, was die Parteien im Parlament wirklich gesagt haben. Die Protokolle findest du auf der Seite dip.bundestag.de.',
          'Abstimmungen im Bundestag: Wir nutzen Daten darüber, wie im Bundestag abgestimmt wurde. Diese Daten kommen von der Seite abgeordnetenwatch.de. Damit vergleichen wir, was die Parteien sagen und was sie im Parlament wirklich tun.',
          'Quellen aus dem Internet: Für das Einordnen von Meinungen nutzt wahl.chat den Dienst Perplexity.ai. Dieser Dienst sucht in guten Quellen im Internet, zum Beispiel auf Seiten mit Nachrichten.',
        ],
        outro:
          'Alle Quellen von wahl.chat findest du auf dieser Seite: /sources',
      },
    },
    {
      id: 'guidelines',
      title: 'An welche Regeln hält sich wahl.chat bei den Antworten?',
      content: {
        intro: 'Für die Antworten im Chat gelten diese Regeln:',
        orderedList: [
          'Mit Quellen: Die Antworten sollen auf dem beruhen, was in den Programmen von den Parteien steht.',
          'Neutral: Die Antworten sollen die Meinungen von den Parteien neutral wiedergeben. Sie sagen nicht, was gut oder schlecht ist.',
          'Nachprüfbar: Zu jeder Aussage gibt es einen Link zur Quelle. So kannst du alles genau nachlesen und selbst prüfen.',
        ],
      },
    },
    {
      id: 'party-selection',
      title: 'Wie wählen wir die Parteien aus?',
      content: {
        paragraphs: [
          'Die ersten Parteien für ganz Deutschland haben wir vor der Bundestagswahl 2025 ausgewählt. Wir haben dabei geschaut: Welche Parteien haben ein Wahlprogramm veröffentlicht? Jetzt wollen wir auch für die anderen Wahlen möglichst alle Parteien zeigen. Dabei freuen wir uns über deine Hilfe.',
          'Fehlt dir eine Partei? Dann schreibe uns eine E-Mail an info@wahl.chat. Schicke uns das Wahlprogramm oder Grundsatzprogramm von der Partei als PDF-Datei mit. Du kannst auch andere wichtige Texte von der Partei schicken. Wir fügen die Partei dann so schnell wie möglich hinzu.',
        ],
      },
    },
    {
      id: 'about-founders',
      title: 'Wer macht wahl.chat und wie ist es entstanden?',
      content: {
        intro:
          '5 Studierende haben wahl.chat gegründet. Sie haben an der LMU München, der TU München und der University of Cambridge studiert. In Cambridge haben sie zusammen an einem Forschungs-Projekt über KI gearbeitet. Heute sind sie mit ihrem Studium fertig.',
        sections: [
          {
            subtitle: 'Das sind die Gründer und das machen sie heute:',
            list: [
              'Sebastian Maier - schreibt seine Doktorarbeit an der LMU München',
              'Anton Wyrowski - arbeitet als Entwickler bei Perplexity',
              'Michel Schimpf - schreibt seine Doktorarbeit an der University of Cambridge',
              'Robin Frasch - schreibt seine Doktorarbeit an der Uni Hamburg',
              'Roman Mayr - arbeitet als Entwickler bei Knowunity',
            ],
          },
        ],
        origin:
          'Ende November 2024 saß das Team in Cambridge beim Mittagessen. Sie sprachen darüber, dass der Opa von dem Rapper Ski Aggu am Wahl-O-Mat mitgearbeitet hat. Da hatten sie eine Idee: Man kann einen neuen Wahl-O-Mat mit KI bauen. Dann hatten sie eine noch spannendere Idee: Man dreht es um und chattet direkt mit den Parteien, die einem wichtig sind. So bekommt man nicht nur eine Antwort zu festen Sätzen. Man kann auch eigene Fragen klären. So ist Ende November 2024 die Idee für wahl.chat entstanden.',
        outro: 'Mehr dazu liest du unter /about-us.',
      },
    },
    {
      id: 'wahl-o-mat-difference',
      title: 'Was ist der Unterschied zwischen wahl.chat und dem Wahl-O-Mat?',
      content: {
        intro:
          'Beim Wahl-O-Mat bekommst du feste Sätze zur Politik. Zu jedem Satz wählst du "finde ich gut", "hier bin ich neutral" oder "hier bin ich dagegen". wahl.chat ist anders. Es ist wie ein offenes Gespräch. So verstehst du besser, was die Parteien wollen.',
        orderedList: [
          'Fragen zu den Themen stellen, die dich am meisten interessieren.',
          'Genau nachfragen, um die Begriffe, Ideen und Pläne von den Parteien richtig zu verstehen.',
          'Meinungen einordnen lassen, um das Für und Wider abzuwägen.',
        ],
      },
    },
    {
      id: 'data-privacy',
      title: 'Sind meine Daten bei wahl.chat sicher?',
      content: {
        paragraphs: [
          'Ja. wahl.chat nutzt keine Cookies. Cookies sind kleine Dateien, die Webseiten auf deinem Gerät speichern. wahl.chat sammelt auch keine persönlichen Daten von dir. Wir speichern nur die Chats. Dabei kann man nicht sehen, von wem ein Chat ist. Andere Menschen können deine Chats nicht öffnen. Dafür sorgen wir mit Zugangs-Kontrollen.',
          'Trotzdem gilt: Schreibe keine privaten oder geheimen Daten über dich in den Chat.',
        ],
      },
    },
    {
      id: 'usage-statistics',
      title: 'Zählt wahl.chat, wie die Seite genutzt wird?',
      content: {
        paragraphs: [
          'Ja. Wir wollen wahl.chat immer besser machen. Darum werten wir die Aufrufe von der Webseite aus. Wir werten auch die Chats aus. Dabei kann man nicht sehen, von wem ein Chat ist. Wir zählen zum Beispiel, wie viele Fragen wahl.chat beantwortet hat. Oder mit welchen Parteien am meisten gechattet wird.',
          'Forscherinnen und Forscher begleiten die Arbeit an wahl.chat. Darum fragen wir dich manchmal, ob du an einer Studie teilnehmen willst. Eine Studie ist eine wissenschaftliche Untersuchung. Die Teilnahme ist immer freiwillig. Wenn du Nein sagst, kannst du wahl.chat ganz normal weiter nutzen. In den Studien nutzen wir die gezählten Daten. Dabei kann man nicht sehen, von wem die Daten sind. Wir wollen so herausfinden, was wahl.chat bewirkt. Und wir wollen die gute Wirkung von wahl.chat noch größer machen.',
        ],
      },
    },
    {
      id: 'learning',
      title: 'Lernt wahl.chat mit der Zeit von allein dazu?',
      content: {
        paragraphs: [
          'Nein. Wir nutzen deine Chats nicht, um die KI weiter zu trainieren. Aber wir arbeiten immer daran, dass die Antworten besser werden. Wir halten unsere Daten immer aktuell. Und wir wollen noch mehr wichtige Texte für die Antworten hinzufügen.',
        ],
      },
    },
    {
      id: 'contribute',
      title: 'Wie kann ich bei wahl.chat mithelfen?',
      content: {
        paragraphs: [
          'wahl.chat ist ein Open-Source-Projekt. Das heißt: Jeder kann unseren Code ansehen. Der Code ist der Text, aus dem ein Computer-Programm besteht. Du findest ihn auf der Seite GitHub unter https://github.com/wahl-chat.',
          'Wir freuen uns über Hilfe. Wir suchen immer Freiwillige, die mit uns die Demokratie stärken wollen. Hast du Lust, mitzumachen? Dann schreibe uns an info@wahl.chat.',
        ],
      },
    },
  ],
};
