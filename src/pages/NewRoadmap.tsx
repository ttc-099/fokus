// src/pages/NewRoadmap.tsx
// the topic box on a page of its own, a tab on a phone

import CreateRoadmap from "../components/CreateRoadmap";
import { usePageTitle } from "../services/pageTitle";

const NewRoadmap = () => {
  usePageTitle("New roadmap");
  return (
    <div className="page new-page">
      <h1 className="page-title">What do you want to learn?</h1>
      <p className="create-intro">
        Type any topic. You get a path of 5 to 12 short modules, and each one has videos, a guide to read and a few questions.
      </p>
      <section className="create-card">
        <CreateRoadmap placeholder="For example, databases" />
      </section>
    </div>
  );
};

export default NewRoadmap;
