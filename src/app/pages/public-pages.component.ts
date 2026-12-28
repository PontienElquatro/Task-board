import { Component, inject, signal } from '@angular/core';
import { RevealDirective } from '../shared/reveal.directive';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  standalone: true, imports: [RouterLink, RevealDirective],
  templateUrl: './public-pages.component.html', styleUrls: ['./public-pages.component.css','./public-refinements.css']
})
export class PublicPagesComponent {
  readonly page = inject(ActivatedRoute).snapshot.data['publicPage'] as 'home' | 'features' | 'about';
  readonly audience = signal<'me' | 'team' | 'company'>('me');
  readonly audiences = [
    { id: 'me' as const, label: 'Pour moi', title: 'Vos tâches, sans prise de tête', text: 'Ouvrez Ma’at et écrivez ce que vous avez à faire. Pas de compte, pas de réglage : tout est classé par ce qui compte, et reste sur votre appareil.', points: ['Ajout en une ligne, avec #étiquette et ! pour la priorité', 'Mode Focus : une tâche à la fois, avec un minuteur', 'Calendrier, projets et documents joints'] },
    { id: 'team' as const, label: 'Pour mon équipe', title: 'Avancer ensemble, sans réunion de plus', text: 'Invitez vos collègues, partagez un projet et répartissez les tâches. Chacun sait ce qui lui revient, et on échange dans la tâche avec des @mentions.', points: ['Responsable sur chaque tâche', 'Commentaires et @mentions', 'Activité de l’équipe au même endroit'] },
    { id: 'company' as const, label: 'Pour mon entreprise', title: 'Tous les départements, un seul espace', text: 'Quand le besoin est là, Ma’at devient l’espace interne de votre entreprise : achats, ventes, logistique, support, finance… configuré avec vous.', points: ['Un espace propre à votre entreprise', 'Une vue d’ensemble pour la direction', 'Rôles et droits par département (en construction)'] },
  ];
  readonly steps = [
    { n: '1', title: 'Écrivez', text: 'Une ligne suffit. Ma’at comprend #étiquette et ! pour la priorité.' },
    { n: '2', title: 'Voyez ce qui compte', text: 'En retard, aujourd’hui, cette semaine, plus tard : le tri se fait tout seul.' },
    { n: '3', title: 'Avancez', text: 'Terminez, replanifiez ou concentrez-vous avec le mode Focus.' },
  ];
  readonly departments = ['Achats', 'Ventes', 'Logistique', 'Support client', 'Finance', 'Ressources humaines', 'Production', 'Direction'];
  readonly enterprise = [
    { title: 'Un espace propre à votre entreprise', text: 'Chaque entreprise dispose de son espace dans Ma’at, séparé des autres, que ses équipes utilisent en interne au quotidien.' },
    { title: 'Tous les départements, au même endroit', text: 'Achats, ventes, logistique, support, finance : chaque département garde ses projets et ses tâches, et la direction a une vue d’ensemble.' },
    { title: 'Adapté à vos besoins', text: 'Nous configurons Ma’at avec vous : vos départements, vos rôles, vos façons de travailler. Pas l’inverse.' },
  ];
  readonly highlights = [
    { title: 'Une tâche, un espace de travail', text: 'Chaque tâche a son numéro (MAAT-12) et sa vue dédiée : description, actions, documents et commentaires au même endroit.' },
    { title: 'Du flux au calendrier', text: 'Retard, aujourd’hui, cette semaine, plus tard : chacun voit ce qui compte. Le calendrier et la chronologie montrent ce qui arrive.' },
    { title: 'Travailler ensemble', text: 'Répartissez les tâches entre collègues et échangez avec des @mentions, sans quitter la tâche.' },
  ];
  readonly groups: { title: string; items: { title: string; text: string; soon?: boolean }[] }[] = [
    { title: 'Organiser son travail', items: [
      { title: 'Un flux par horizon', text: 'Vos tâches sont classées en retard, aujourd’hui, cette semaine et plus tard. Glissez une tâche pour la replanifier. Ajoutez-en une en une ligne, avec #étiquette et ! pour la priorité.' },
      { title: 'Un mode Focus', text: 'Une session cadrée : une seule tâche à l’écran, un minuteur de 25, 45 ou 60 minutes, puis un bilan.' },
      { title: 'Recherche et commandes', text: 'Ctrl K ouvre la palette : retrouvez une tâche, un projet ou lancez une action sans quitter le clavier.' },
    ]},
    { title: 'Travailler une tâche en détail', items: [
      { title: 'Une vue tâche complète', text: 'Une bande de commandes, un explorateur et un éditeur, comme dans un éditeur de code. Chaque tâche porte un numéro d’identification.' },
      { title: 'Actions et description', text: 'Découpez en actions avec un responsable, une description et des sous-actions. Écrivez la description avec titres, listes et liens.' },
      { title: 'Documents joints', text: 'Joignez PDF, Excel, Word, e-mail, image ou vidéo et ouvrez-les dans un onglet, sans quitter la tâche. Les fichiers restent sur votre appareil.' },
    ]},
    { title: 'Planifier et suivre', items: [
      { title: 'Des projets', text: 'Une fiche par projet : progression, tâches, retards et prochaine échéance.' },
      { title: 'Un calendrier', text: 'Mois, semaine, agenda ou chronologie. Filtrez par projet, statut ou responsable.' },
    ]},
    { title: 'Collaborer', items: [
      { title: 'Équipe', text: 'Invitez des collègues, partagez un projet et répartissez les tâches selon les droits de chacun (avec un compte). Les assignations, @mentions et l’activité sont en aperçu.' },
      { title: 'Vos données restent à vous', text: 'Travaillez en local ou connectez-vous pour la sauvegarde cloud. Exportez une copie quand vous le souhaitez.' },
    ]},
    { title: 'Pour les entreprises', items: [
      { title: 'Un espace dédié par entreprise', text: 'Un espace Ma’at propre à votre entreprise, utilisé en interne par vos équipes.', soon: true },
      { title: 'Tous les départements', text: 'Centralisez les tâches des achats, des ventes, de la logistique, du support, de la finance… avec une vue d’ensemble pour la direction.', soon: true },
      { title: 'Rôles et droits', text: 'Décidez qui voit quoi et qui peut modifier quoi, par département et par projet.', soon: true },
    ]},
  ];
}
