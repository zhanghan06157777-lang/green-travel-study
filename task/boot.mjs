import {mountParticipant} from './participant.mjs?v=20261111-batch2';
const root=document.querySelector('#activity');
if(root)mountParticipant(root,root.dataset.condition);
