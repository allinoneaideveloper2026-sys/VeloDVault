// VV-VERSION 1.12
// Bundles the Capacitor plugins into one file the single-page app can use without a build system.
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { TextRecognition } from '@capacitor-mlkit/text-recognition';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, onAuthStateChanged, deleteUser, reauthenticateWithCredential, EmailAuthProvider } from 'firebase/auth';

window.VVP = {
  Capacitor, Http: CapacitorHttp, Camera: { Camera, CameraResultType, CameraSource }, TextRecognition: { TextRecognition }, Filesystem: { Filesystem, Directory }, LocalNotifications, BiometricAuth, SecureStorage, SocialLogin, native: Capacitor.isNativePlatform(),
  Firebase: { initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, onAuthStateChanged, deleteUser, reauthenticateWithCredential, EmailAuthProvider }
};
