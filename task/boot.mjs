import {mountParticipant} from './participant.mjs?v=20261209-batch3';
const root=document.querySelector('#activity');
if(root)mountParticipant(root,root.dataset.condition);
