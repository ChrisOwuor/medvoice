import { useMutation } from '@tanstack/react-query'
import { cancelRecording, cancelRoom, confirmRoomAudio, createRoom, endRoom, joinRoom, startRoom } from '../api/rooms.api'

export function useCreateRoom() {
  return useMutation({ mutationFn: createRoom })
}

export function useJoinRoom() {
  return useMutation({ mutationFn: (id: string) => joinRoom(id) })
}

export function useConfirmRoomAudio() {
  return useMutation({ mutationFn: ({ id, consentConfirmed }: { id: string; consentConfirmed: true }) => confirmRoomAudio(id, consentConfirmed) })
}

export function useStartRoom() {
  return useMutation({ mutationFn: startRoom })
}

export function useEndRoom() {
  return useMutation({ mutationFn: endRoom })
}

export function useCancelRecording() {
  return useMutation({ mutationFn: cancelRecording })
}

export function useCancelRoom() {
  return useMutation({ mutationFn: cancelRoom })
}
