import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { UserProfile, Role } from '../types';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  refreshProfile: () => Promise<UserProfile | null>;
  setAssignedWard: (wardId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = async (firebaseUser: User): Promise<UserProfile | null> => {
    try {
      const uid = firebaseUser.uid;
      const userEmail = firebaseUser.email || '';
      const docRef = doc(db, 'users', uid);
      const docSnap = await getDoc(docRef);

      let profileData: Partial<UserProfile> = {};

      if (docSnap.exists()) {
        profileData = { id: docSnap.id, ...docSnap.data() } as UserProfile;
      }

      // If document is missing name or does not exist, search by email to sync profile from existing record
      if (!profileData.name && userEmail) {
        try {
          const q = query(collection(db, 'users'), where('email', '==', userEmail));
          const querySnap = await getDocs(q);
          const foundDoc = querySnap.docs.find(d => d.data().name);
          if (foundDoc) {
            const existingData = foundDoc.data();
            profileData = {
              id: uid,
              email: userEmail,
              name: existingData.name || '',
              nip: existingData.nip || '',
              role: (existingData.role as Role) || 'nutritionist',
              photoURL: existingData.photoURL || profileData.photoURL || '',
              assignedWardId: existingData.assignedWardId || profileData.assignedWardId || '',
              createdAt: existingData.createdAt || serverTimestamp(),
            };

            // Sync merged data back to the primary user document
            await setDoc(docRef, profileData, { merge: true });
          }
        } catch (queryErr) {
          console.warn('Could not query profile by email:', queryErr);
        }
      }

      // Fallback defaults if still missing
      if (!profileData.name && userEmail) {
        // Admin emails list check
        const isAdmin = ['f1b02310096@student.unram.ac.id', 'nahdah031@gmail.com', 'arifah031@gmail.com', 'abdulhabir66@gmail.com'].includes(userEmail);
        const defaultName = firebaseUser.displayName || userEmail.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        
        profileData = {
          id: uid,
          email: userEmail,
          name: profileData.name || defaultName,
          nip: profileData.nip || 'F1B02310096',
          role: (profileData.role as Role) || (isAdmin ? 'admin' : 'nutritionist'),
          photoURL: profileData.photoURL || '',
          assignedWardId: profileData.assignedWardId || '',
          createdAt: profileData.createdAt || serverTimestamp(),
        };

        try {
          await setDoc(docRef, profileData, { merge: true });
        } catch (e) {
          console.warn('Could not save default profile:', e);
        }
      }

      const finalProfile = profileData as UserProfile;
      setProfile(finalProfile);
      return finalProfile;
    } catch (error) {
      console.error("Error fetching profile:", error);
      setProfile(null);
      return null;
    }
  };

  useEffect(() => {
    let unsubscribeDoc: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await fetchProfile(firebaseUser);

        // Setup real-time listener for user profile document
        const docRef = doc(db, 'users', firebaseUser.uid);
        unsubscribeDoc = onSnapshot(docRef, (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            setProfile(prev => ({
              ...(prev || {}),
              id: docSnap.id,
              ...data
            } as UserProfile));
          }
        }, (err) => {
          console.warn('Realtime profile listener error:', err);
        });
      } else {
        setProfile(null);
        if (unsubscribeDoc) {
          unsubscribeDoc();
          unsubscribeDoc = null;
        }
      }
      setLoading(false);
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeDoc) unsubscribeDoc();
    };
  }, []);

  const refreshProfile = async () => {
    if (user) {
      return await fetchProfile(user);
    }
    return null;
  };

  const setAssignedWard = async (wardId: string) => {
    if (!user) return;
    try {
      const docRef = doc(db, 'users', user.uid);
      await updateDoc(docRef, { assignedWardId: wardId });
      setProfile(prev => prev ? { ...prev, assignedWardId: wardId } : null);
    } catch (err) {
      console.warn('Error updating assigned ward:', err);
    }
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, refreshProfile, setAssignedWard }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
