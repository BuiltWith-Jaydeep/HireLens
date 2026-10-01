import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { CompanySize } from "@shared/types";

export interface CandidateStep1Data {
  firstName: string;
  fatherName: string;
  surname: string;
  email: string;
  mobile: string;
}

export interface CandidateStep2Data {
  location: string;
  jobTitle: string;
  experienceLevel: string;
  skills: string[];
}

export interface CandidateStep3Data {
  linkedIn: string;
  portfolio: string;
  preferredLocation: string;
  expectedSalary: string;
  workPreference: string;
  acceptTerms: boolean;
}

export interface RecruiterStep1Data {
  firstName: string;
  fatherName: string;
  surname: string;
  email: string;
  mobile: string;
}

export interface RecruiterStep2Data {
  companyName: string;
  /** One of the non-overlapping bands in types/company.ts. */
  companySize: CompanySize;
  industry: string;
  designation: string;
  location: string;
}

export interface RecruiterStep3Data {
  linkedIn: string;
  website: string;
  acceptTerms: boolean;
}

interface AuthStore {
  candidate: {
    step1: CandidateStep1Data;
    step2: CandidateStep2Data;
    step3: CandidateStep3Data;
  };
  recruiter: {
    step1: RecruiterStep1Data;
    step2: RecruiterStep2Data;
    step3: RecruiterStep3Data;
  };
  setCandidateStep1: (payload: CandidateStep1Data) => void;
  setCandidateStep2: (payload: CandidateStep2Data) => void;
  setCandidateStep3: (payload: CandidateStep3Data) => void;
  resetCandidate: () => void;
  setRecruiterStep1: (payload: RecruiterStep1Data) => void;
  setRecruiterStep2: (payload: RecruiterStep2Data) => void;
  setRecruiterStep3: (payload: RecruiterStep3Data) => void;
  resetRecruiter: () => void;
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set) => ({
      candidate: {
        step1: {
          firstName: "",
          fatherName: "",
          surname: "",
          email: "",
          mobile: "",
        },
        step2: {
          location: "",
          jobTitle: "",
          experienceLevel: "Fresher",
          skills: [],
        },
        step3: {
          linkedIn: "",
          portfolio: "",
          preferredLocation: "",
          expectedSalary: "",
          workPreference: "Remote",
          acceptTerms: false,
        },
      },
      recruiter: {
        step1: {
          firstName: "",
          fatherName: "",
          surname: "",
          email: "",
          mobile: "",
        },
        step2: {
          companyName: "",
          companySize: "1-10",
          industry: "",
          designation: "Recruiter",
          location: "",
        },
        step3: {
          linkedIn: "",
          website: "",
          acceptTerms: false,
        },
      },
      setCandidateStep1: (payload) => set((state) => ({
        candidate: { ...state.candidate, step1: payload },
      })),
      setCandidateStep2: (payload) => set((state) => ({
        candidate: { ...state.candidate, step2: payload },
      })),
      setCandidateStep3: (payload) => set((state) => ({
        candidate: { ...state.candidate, step3: payload },
      })),
      resetCandidate: () => set({
        candidate: {
          step1: { firstName: "", fatherName: "", surname: "", email: "", mobile: "" },
          step2: { location: "", jobTitle: "", experienceLevel: "Fresher", skills: [] },
          step3: { linkedIn: "", portfolio: "", preferredLocation: "", expectedSalary: "", workPreference: "Remote", acceptTerms: false },
        },
      }),
      setRecruiterStep1: (payload) => set((state) => ({
        recruiter: { ...state.recruiter, step1: payload },
      })),
      setRecruiterStep2: (payload) => set((state) => ({
        recruiter: { ...state.recruiter, step2: payload },
      })),
      setRecruiterStep3: (payload) => set((state) => ({
        recruiter: { ...state.recruiter, step3: payload },
      })),
      resetRecruiter: () => set({
        recruiter: {
          step1: { firstName: "", fatherName: "", surname: "", email: "", mobile: "" },
          step2: { companyName: "", companySize: "1-10", industry: "", designation: "Recruiter", location: "" },
          step3: { linkedIn: "", website: "", acceptTerms: false },
        },
      }),
    }),
    {
      name: "hirelens-auth-store",
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);
