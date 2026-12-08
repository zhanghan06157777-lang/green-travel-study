import {mountParticipant} from './participant.mjs?v=20261208-copy1';
const root=document.querySelector('#activity');
if(root)mountParticipant(root,root.dataset.condition);
