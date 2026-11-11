import {mountParticipant} from './participant.mjs?v=20261111-city-gift1';
const root=document.querySelector('#activity');
if(root)mountParticipant(root,root.dataset.condition);
